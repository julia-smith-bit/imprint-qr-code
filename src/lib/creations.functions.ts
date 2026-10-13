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
import { isPasscodeShape, normalizePasscode, passcodeHash } from "@/lib/library";
import { DB_LIMITS, HUB_SAVE_MAX, allowRequest, clientKey } from "@/lib/rate-limit";
import { normalizeUsername } from "@/lib/username";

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

async function assertSameOrigin() {
  const guard = await import("@/lib/guard.server");
  guard.assertSameOrigin();
}

export const LOCKED_MESSAGE =
  "Your 7-day access ended. Unlock My creations with your passcode to keep editing.";
const NEEDS_ACCOUNT = "Choose a username to save your page.";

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
  logoImageId: string | null;
  links: LinkItem[];
};

export const saveCreation = createServerFn({ method: "POST" })
  .validator((input: SaveCreationInput) => input)
  .handler(async ({ data }): Promise<SaveCreationResult> => {
    await assertSameOrigin();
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

    if (data.id && !isCreationId(data.id)) throw new Error("Could not save this page.");
    // Libraries are only made by createAccount, behind its own limits.
    const current = await session();
    if (!current) throw new Error(data.id ? LOCKED_MESSAGE : NEEDS_ACCOUNT);
    if (!current.username) throw new Error(NEEDS_ACCOUNT);
    const sql = await db();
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

    return { id, path: creationPath(kind, id), logoImageId, links };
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
  | {
      unlocked: true;
      /** Null for libraries made before usernames, until one is claimed. */
      username: string | null;
      expiresAt: number;
      creations: LibraryItem[];
    };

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
      username: current.username,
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

/**
 * The passcode alone unlocks. The username is optional (it lets password
 * managers fill the form); when given it must belong to the same library,
 * and a mismatch gets the same answer as a wrong passcode.
 */
export const unlockLibrary = createServerFn({ method: "POST" })
  .validator((input: { passcode: string; username?: string }) => input)
  .handler(async ({ data }): Promise<{ expiresAt: number; username: string | null }> => {
    await assertSameOrigin();
    const { enforceLimit } = await import("@/lib/guard.server");
    await enforceLimit("unlock", DB_LIMITS.unlock, "Too many tries. Wait a minute and try again.");
    await enforceLimit(
      "unlock-daily",
      DB_LIMITS.unlockDaily,
      "Too many tries today. Try again tomorrow.",
    );
    const normalized = normalizePasscode(String(data.passcode ?? "").slice(0, 64));
    const username = normalizeUsername(String(data.username ?? "").slice(0, 64));
    const mismatch = "That passcode doesn't match any creations.";
    if (!isPasscodeShape(normalized)) throw new Error(mismatch);
    const sql = await db();
    const rows = await sql<{ id: string; username: string | null; session_version: number }>`
      select id, username, session_version from libraries
      where code_hash = ${await passcodeHash(normalized)}
    `;
    const library = rows[0];
    if (!library || (username && library.username !== username)) throw new Error(mismatch);
    const { startSession } = await import("@/lib/session.server");
    return {
      expiresAt: startSession(library.id, Number(library.session_version)),
      username: library.username,
    };
  });

/** Sign out this device only. */
export const lockLibrary = createServerFn({ method: "POST" }).handler(async () => {
  await assertSameOrigin();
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
    await assertSameOrigin();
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
