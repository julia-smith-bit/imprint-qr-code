import { createServerFn } from "@tanstack/react-start";
import {
  CREATION_ID_LENGTH,
  creationPath,
  isCreationId,
  isPageLayout,
  parseContactData,
  parseLinksData,
  randomId,
  sanitizeContact,
  sanitizeLinksPage,
  type ContactData,
  type CreationKind,
  type LinkDraft,
  type LinkItem,
  type LinksData,
  type PageLayout,
} from "@/lib/creations";
import { IMAGE_ID_LENGTH, decodeImageDataUrl, isImageId } from "@/lib/images";
import {
  generatePasscode,
  isPasscodeShape,
  normalizePasscode,
  passcodeHash,
} from "@/lib/library";
import { HUB_SAVE_MAX, UNLOCK_MAX, allowRequest, clientKey } from "@/lib/rate-limit";

// ---------- shared server helpers (dynamic imports keep them out of the client)

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function requestKey(prefix: string): Promise<string> {
  const { getRequest } = await import("@tanstack/react-start/server");
  try {
    return `${prefix}:${clientKey(getRequest())}`;
  } catch {
    return prefix;
  }
}

async function session() {
  const { getSession } = await import("@/lib/session.server");
  return getSession();
}

const LOCKED_MESSAGE =
  "Your 7-day access ended. Unlock My creations with your passcode to keep editing.";

type Sql = Awaited<ReturnType<typeof db>>;

async function ownedCreation(sql: Sql, id: string, libraryId: string) {
  const rows = await sql<{ library_id: string; kind: CreationKind }>`
    select library_id, kind from creations where id = ${id}
  `;
  const row = rows[0];
  if (!row || row.library_id !== libraryId) return null;
  return row;
}

async function insertImage(
  sql: Sql,
  libraryId: string,
  creationId: string,
  image: { bytes: Uint8Array; mime: string },
): Promise<string> {
  const id = randomId(IMAGE_ID_LENGTH);
  await sql`
    insert into images (id, library_id, creation_id, mime, bytes)
    values (${id}, ${libraryId}, ${creationId}, ${image.mime}, ${Buffer.from(image.bytes)})
  `;
  return id;
}

/** Fetch automatic covers for links whose URL changed, within a time budget. */
async function resolveAutoCovers(
  sql: Sql,
  libraryId: string,
  creationId: string,
  links: LinkItem[],
): Promise<void> {
  const pending = links.filter(
    (link) => link.imageSource === "auto" && link.previewFor !== link.url,
  );
  if (pending.length === 0) return;
  const { fetchLinkPreview } = await import("@/lib/link-preview.server");
  const deadline = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500));
  await Promise.all(
    pending.map(async (link) => {
      const image = await Promise.race([fetchLinkPreview(link.url, 4000), deadline]);
      link.previewFor = link.url;
      link.imageId = image ? await insertImage(sql, libraryId, creationId, image) : null;
    }),
  );
}

// ---------- save

export type SaveCreationInput = {
  id?: string | null;
  kind: CreationKind;
  layout?: PageLayout;
  title?: string;
  bio?: string;
  links?: LinkDraft[];
  contact?: Partial<ContactData>;
  /** Existing logo to keep (null clears it). Ignored when `logoUpload` is set. */
  logoImageId?: string | null;
  logoUpload?: string;
  /** New covers as data URLs, keyed by the index of the row in `links`. */
  coverUploads?: Record<string, string>;
};

export type SaveCreationResult = {
  id: string;
  path: string;
  passcode?: string;
  logoImageId: string | null;
  links: LinkItem[];
};

export const saveCreation = createServerFn({ method: "POST" })
  .validator((input: SaveCreationInput) => input)
  .handler(async ({ data }): Promise<SaveCreationResult> => {
    const kind: CreationKind = data.kind === "contact" ? "contact" : "links";
    const layout: PageLayout = isPageLayout(data.layout) ? data.layout : "simple";

    let title: string;
    let links: LinkItem[] = [];
    let sources: number[] = [];
    let payload: LinksData | ContactData;
    if (kind === "links") {
      const result = sanitizeLinksPage({
        title: String(data.title ?? ""),
        bio: String(data.bio ?? ""),
        links: Array.isArray(data.links) ? data.links : [],
      });
      if (result.state !== "ready") {
        throw new Error(result.state === "invalid" ? result.error : "Add at least one link.");
      }
      title = result.title;
      links = result.data.links;
      sources = result.sources;
      payload = result.data;
    } else {
      const result = sanitizeContact(data.contact ?? {});
      if (result.state !== "ready") {
        throw new Error(result.state === "invalid" ? result.error : "Add a name.");
      }
      title = result.title;
      payload = result.data;
    }

    const logoUpload =
      data.logoUpload === undefined ? undefined : decodeImageDataUrl(data.logoUpload);
    if (logoUpload === null) throw new Error("Use a PNG, JPG, or WebP logo.");
    const coverUploads = new Map<number, { bytes: Uint8Array; mime: string }>();
    for (const [key, value] of Object.entries(data.coverUploads ?? {})) {
      const index = Number(key);
      const image = decodeImageDataUrl(value);
      if (!Number.isInteger(index) || !image) {
        throw new Error("Use a PNG, JPG, or WebP cover image.");
      }
      coverUploads.set(index, image);
    }

    if (!allowRequest(await requestKey("save"), Date.now(), HUB_SAVE_MAX).ok) {
      throw new Error("Too many saves. Wait a moment and try again.");
    }

    const sql = await db();
    let current = await session();
    let passcode: string | undefined;

    if (data.id) {
      if (!isCreationId(data.id)) throw new Error("Could not save this page.");
      if (!current) throw new Error(LOCKED_MESSAGE);
    } else if (!current) {
      // First save without a session: open a new library for this creator.
      const { startSession } = await import("@/lib/session.server");
      for (let attempt = 0; attempt < 3 && !current; attempt += 1) {
        const code = generatePasscode();
        const libraryId = randomId(CREATION_ID_LENGTH);
        try {
          await sql`
            insert into libraries (id, code_hash)
            values (${libraryId}, ${await passcodeHash(normalizePasscode(code))})
          `;
        } catch {
          continue; // astronomically unlikely hash/id collision: try again
        }
        passcode = code;
        current = { libraryId, expiresAt: startSession(libraryId) };
      }
      if (!current) throw new Error("Could not save this page. Try again.");
    }
    const libraryId = current.libraryId;

    let id: string;
    if (data.id) {
      const owned = await ownedCreation(sql, data.id, libraryId);
      if (!owned || owned.kind !== kind) {
        throw new Error("This page belongs to a different passcode.");
      }
      id = data.id;
    } else {
      id = randomId(CREATION_ID_LENGTH);
      await sql`
        insert into creations (id, library_id, kind, title, layout, data)
        values (${id}, ${libraryId}, ${kind}, ${title}, ${layout}, ${"{}"})
      `;
    }

    // Images: only ids already attached to this creation may be kept.
    const existing = new Set(
      (await sql<{ id: string }>`select id from images where creation_id = ${id}`).map(
        (row) => row.id,
      ),
    );
    const keep = (value: string | null | undefined) =>
      isImageId(value) && existing.has(value) ? value : null;

    const logoImageId = logoUpload
      ? await insertImage(sql, libraryId, id, logoUpload)
      : keep(data.logoImageId);

    if (kind === "links") {
      for (const [index, link] of links.entries()) {
        const upload = coverUploads.get(sources[index] ?? -1);
        if (upload) {
          link.imageSource = "upload";
          link.previewFor = null;
          link.imageId = await insertImage(sql, libraryId, id, upload);
        } else if (link.imageId && !existing.has(link.imageId)) {
          link.imageId = null;
          if (link.imageSource === "upload") link.imageSource = "auto";
        }
      }
      await resolveAutoCovers(sql, libraryId, id, links);
      payload = { ...(payload as LinksData), links };
    }

    const referenced = [logoImageId, ...links.map((link) => link.imageId)].filter(
      (value): value is string => Boolean(value),
    );
    await sql`
      update creations
      set title = ${title},
          layout = ${layout},
          data = ${JSON.stringify(payload)},
          logo_image_id = ${logoImageId},
          updated_at = now()
      where id = ${id}
    `;
    // Drop images this creation no longer shows (replaced or removed).
    await sql`
      delete from images
      where creation_id = ${id} and not (id = any(${referenced}::text[]))
    `;

    return { id, path: creationPath(kind, id), passcode, logoImageId, links };
  });

// ---------- public read

export type PublicCreation =
  | {
      kind: "links";
      title: string;
      layout: PageLayout;
      logoImageId: string | null;
      data: LinksData;
    }
  | {
      kind: "contact";
      title: string;
      layout: PageLayout;
      logoImageId: string | null;
      data: ContactData;
    };

type CreationRow = {
  id: string;
  kind: CreationKind;
  title: string;
  layout: string;
  data: string;
  logo_image_id: string | null;
  updated_at: string | Date;
};

function toPublic(row: CreationRow): PublicCreation | null {
  const layout = isPageLayout(row.layout) ? row.layout : "simple";
  const logoImageId = isImageId(row.logo_image_id) ? row.logo_image_id : null;
  if (row.kind === "links") {
    const data = parseLinksData(row.data);
    if (data.links.length === 0) return null;
    return { kind: "links", title: row.title.trim(), layout, logoImageId, data };
  }
  const data = parseContactData(row.data);
  if (!data) return null;
  return { kind: "contact", title: row.title.trim(), layout, logoImageId, data };
}

export const getPublicCreation = createServerFn({ method: "GET" })
  .validator((input: { id: string; kind: CreationKind }) => input)
  .handler(async ({ data }): Promise<PublicCreation | null> => {
    if (!isCreationId(data.id)) return null;
    const sql = await db();
    const rows = await sql<CreationRow>`
      select id, kind, title, layout, data, logo_image_id, updated_at
      from creations where id = ${data.id}
    `;
    const row = rows[0];
    if (!row || row.kind !== data.kind) return null;
    return toPublic(row);
  });

// ---------- library ("My creations")

export type LibraryItem = {
  id: string;
  kind: CreationKind;
  title: string;
  path: string;
  logoImageId: string | null;
  updatedAt: string;
};

export type LibraryState =
  | { unlocked: false }
  | { unlocked: true; expiresAt: number; creations: LibraryItem[] };

export const getLibrary = createServerFn({ method: "GET" }).handler(
  async (): Promise<LibraryState> => {
    const current = await session();
    if (!current) return { unlocked: false };
    const sql = await db();
    const rows = await sql<CreationRow>`
      select id, kind, title, layout, data, logo_image_id, updated_at
      from creations where library_id = ${current.libraryId}
      order by updated_at desc
      limit 200
    `;
    return {
      unlocked: true,
      expiresAt: current.expiresAt,
      creations: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title.trim(),
        path: creationPath(row.kind, row.id),
        logoImageId: isImageId(row.logo_image_id) ? row.logo_image_id : null,
        updatedAt: new Date(row.updated_at).toISOString(),
      })),
    };
  },
);

export const unlockLibrary = createServerFn({ method: "POST" })
  .validator((input: { passcode: string }) => input)
  .handler(async ({ data }): Promise<{ expiresAt: number }> => {
    if (!allowRequest(await requestKey("unlock"), Date.now(), UNLOCK_MAX).ok) {
      throw new Error("Too many tries. Wait a minute and try again.");
    }
    const normalized = normalizePasscode(String(data.passcode ?? "").slice(0, 64));
    const mismatch = "That passcode doesn't match any creations.";
    if (!isPasscodeShape(normalized)) throw new Error(mismatch);
    const sql = await db();
    const rows = await sql<{ id: string }>`
      select id from libraries where code_hash = ${await passcodeHash(normalized)}
    `;
    const library = rows[0];
    if (!library) throw new Error(mismatch);
    const { startSession } = await import("@/lib/session.server");
    return { expiresAt: startSession(library.id) };
  });

export const lockLibrary = createServerFn({ method: "POST" }).handler(async () => {
  const { endSession } = await import("@/lib/session.server");
  endSession();
  return { ok: true };
});

export type EditableCreation = PublicCreation & { id: string };

export const getCreationForEdit = createServerFn({ method: "GET" })
  .validator((input: { id: string }) => input)
  .handler(async ({ data }): Promise<EditableCreation> => {
    const current = await session();
    if (!current) throw new Error(LOCKED_MESSAGE);
    if (!isCreationId(data.id)) throw new Error("This page doesn't exist.");
    const sql = await db();
    const rows = await sql<CreationRow & { library_id: string }>`
      select id, library_id, kind, title, layout, data, logo_image_id, updated_at
      from creations where id = ${data.id}
    `;
    const row = rows[0];
    if (!row || row.library_id !== current.libraryId) {
      throw new Error("This page belongs to a different passcode.");
    }
    const creation = toPublic(row);
    if (!creation) throw new Error("This page can't be opened for editing.");
    return { ...creation, id: row.id };
  });

export const deleteCreation = createServerFn({ method: "POST" })
  .validator((input: { id: string }) => input)
  .handler(async ({ data }) => {
    const current = await session();
    if (!current) throw new Error(LOCKED_MESSAGE);
    if (!isCreationId(data.id)) throw new Error("This page doesn't exist.");
    const sql = await db();
    // Images go with it (images.creation_id cascades).
    await sql`
      delete from creations
      where id = ${data.id} and library_id = ${current.libraryId}
    `;
    return { ok: true };
  });
