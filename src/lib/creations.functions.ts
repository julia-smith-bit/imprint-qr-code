import { createServerFn } from "@tanstack/react-start";
import { normalizeLinkUrl } from "@/lib/addresses";
import type { ImageCrop } from "@/lib/crop";
import {
  CREATION_ID_LENGTH,
  creationPath,
  isCreationId,
  layoutFor,
  parseContactData,
  parseLinksData,
  randomId,
  sanitizeContact,
  sanitizeLinksPage,
  serializeLinksData,
  type ContactData,
  type ContactInput,
  type CreationKind,
  type ItemDraft,
  type LinkDraft,
  type LinkItem,
  type LinksData,
  type PageLayout,
  type SocialsPosition,
} from "@/lib/creations";
import { entitlementsFor } from "@/lib/entitlements";
import { IMAGE_ID_LENGTH, decodeImageDataUrl, isImageId } from "@/lib/images";
import { isPasscodeShape, normalizePasscode } from "@/lib/library";
import { canWrite, readOnlyMessage } from "@/lib/account-access";
import { DB_LIMITS, HUB_SAVE_MAX, allowRequest, clientKey } from "@/lib/rate-limit";
import {
  applyEntitlements,
  parseTheme,
  sanitizeTheme,
  serializeTheme,
  sanitizeBanner,
  type BannerFocus,
  type BannerSettings,
  type ThemeSettings,
} from "@/lib/theme";
import { isStoredUsernameShape, normalizeUsername, usernameKey } from "@/lib/username";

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
/** A save was refused because the page changed elsewhere since it was opened. */
export const CONFLICT_MESSAGE =
  "This page was changed in another tab or on another device since you opened it.";

type Sql = Awaited<ReturnType<typeof db>>;

async function ownedCreation(sql: Sql, id: string, libraryId: string) {
  const rows = await sql<{
    library_id: string;
    kind: CreationKind;
    theme: string;
    revision: number;
  }>`
    select library_id, kind, theme, revision from creations where id = ${id}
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
  const { images } = await import("@/lib/image-store.server");
  const store = await images();
  // Bytes first: a row always means the image can be served. If the row fails,
  // nothing points at the object, so take it back out.
  const { sizeBytes, sha256 } = await store.put(id, image.bytes, image.mime);
  try {
    await sql`
      insert into images (id, library_id, creation_id, mime, stored_in, size_bytes, sha256)
      values (${id}, ${libraryId}, ${creationId}, ${image.mime}, 'r2', ${sizeBytes}, ${sha256})
    `;
  } catch (error) {
    await store.remove([id]);
    throw error;
  }
  return id;
}

async function removeImageObjects(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { images } = await import("@/lib/image-store.server");
  await (await images()).remove(ids);
}

/** Something with an address and a cover found for it (a link, a contact's website). */
type CoverTarget = {
  url: string;
  imageId: string | null;
  previewFor: string | null;
  imageSource?: LinkItem["imageSource"];
  /** The visible area chosen on the previous cover: a new cover drops it. */
  crop?: ImageCrop;
  ratio?: number;
};

/** Fetch automatic covers for links whose URL changed, within a time budget. */
async function resolveAutoCovers(
  sql: Sql,
  libraryId: string,
  creationId: string,
  links: CoverTarget[],
): Promise<void> {
  const pending = links.filter(
    (link) => (link.imageSource ?? "auto") === "auto" && link.previewFor !== link.url,
  );
  if (pending.length === 0) return;
  const { fetchLinkPreview } = await import("@/lib/link-preview.server");
  const deadline = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500));
  await Promise.all(
    pending.map(async (link) => {
      const image = await Promise.race([fetchLinkPreview(link.url, 4000), deadline]);
      link.previewFor = link.url;
      link.imageId = image ? await insertImage(sql, libraryId, creationId, image) : null;
      delete link.crop;
      delete link.ratio;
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
  /** Link Hub content in order: links, section headers, text blocks. */
  items?: ItemDraft[];
  /** Before items existed: links only (still accepted). */
  links?: LinkDraft[];
  socials?: unknown[];
  socialsAt?: SocialsPosition;
  contact?: ContactInput;
  /** A new contact photo as a data URL (its stored id then goes in the contact). */
  photoUpload?: string;
  /** Existing logo to keep (null clears it). Ignored when `logoUpload` is set. */
  logoImageId?: string | null;
  logoUpload?: string;
  /** New covers as data URLs, keyed by the index of the row in `links`. */
  coverUploads?: Record<string, string>;
  /** Which of those were found by Find again (they stay automatic covers). */
  coverFound?: string[];
  /** Contact pages: covers found by Find again, by "website" or the link's id. */
  contactCoverUploads?: Record<string, string>;
  /** How the page looks. Left out: the stored theme is kept as it is. */
  theme?: ThemeSettings;
  /** A new banner photo as a data URL (its stored id then goes in the theme). */
  bannerUpload?: string;
  /** How the new photo shows (position, display, height…), checked like the theme. */
  bannerStyle?: Omit<BannerSettings, "imageId">;
  /** Older studios sent only the position (then a word: top, center, bottom). */
  bannerFocus?: BannerFocus | string;
  /**
   * The revision this edit started from. When the page has moved on since,
   * the save is refused (CONFLICT_MESSAGE). Left out: saved regardless
   * (overwrite, or an older studio).
   */
  baseRevision?: number | null;
};

export type SaveCreationResult = {
  id: string;
  path: string;
  logoImageId: string | null;
  bannerImageId: string | null;
  /** Contact pages: the stored photo. */
  photoImageId: string | null;
  links: LinkItem[];
  /** Contact pages: the covers found for the website and links (bento). */
  contactCovers: ContactCovers | null;
  /** The page's revision after this save (send it back as `baseRevision`). */
  revision: number;
};

/** A cover as a save settles it: the image, the address it is for, its area. */
type SavedCover = {
  imageId: string | null;
  previewFor: string | null;
  crop?: ImageCrop;
  ratio?: number;
};

export type ContactCovers = {
  website: SavedCover;
  links: (SavedCover & { id: string })[];
};

function contactCovers(contact: ContactData): ContactCovers {
  return {
    website: {
      imageId: contact.websiteImageId,
      previewFor: contact.websitePreviewFor,
      crop: contact.websiteCrop,
      ratio: contact.websiteRatio,
    },
    links: contact.links.map(({ id, imageId, previewFor, crop, ratio }) => ({
      id,
      imageId,
      previewFor,
      crop,
      ratio,
    })),
  };
}

export const saveCreation = createServerFn({ method: "POST" })
  .validator((input: SaveCreationInput) => input)
  .handler(async ({ data }): Promise<SaveCreationResult> => {
    await assertSameOrigin();
    const kind: CreationKind = data.kind === "contact" ? "contact" : "links";
    const layout: PageLayout = layoutFor(kind, data.layout);

    if (!allowRequest(await requestKey("save"), Date.now(), HUB_SAVE_MAX).ok) {
      throw new Error("Too many saves. Wait a moment and try again.");
    }
    if (data.id && !isCreationId(data.id)) throw new Error("Could not save this page.");
    // Libraries are only made by createAccount, behind its own limits.
    const current = await session();
    if (!current) throw new Error(data.id ? LOCKED_MESSAGE : NEEDS_ACCOUNT);
    if (!current.username) throw new Error(NEEDS_ACCOUNT);
    // Suspended, deleting and lapsed accounts are read-only (library_access).
    if (!canWrite(current.state)) throw new Error(readOnlyMessage(current.state));
    const libraryId = current.libraryId;
    const entitlements = entitlementsFor(libraryId);
    // Counted per account in the database, so every function instance agrees.
    const { enforceLimit } = await import("@/lib/guard.server");
    await Promise.all([
      enforceLimit("save", DB_LIMITS.save, "Too many saves. Wait a moment and try again.", libraryId),
      enforceLimit(
        "save-daily",
        DB_LIMITS.saveDaily,
        "Too many saves today. Try again tomorrow.",
        libraryId,
      ),
    ]);
    const baseRevision =
      typeof data.baseRevision === "number" && Number.isInteger(data.baseRevision)
        ? data.baseRevision
        : null;

    let title: string;
    let links: LinkItem[] = [];
    let sources: number[] = [];
    let payload: LinksData | ContactData;
    if (kind === "links") {
      const result = sanitizeLinksPage(
        {
          title: String(data.title ?? ""),
          bio: String(data.bio ?? ""),
          // An older studio sends `links`; the current one sends `items`.
          items: Array.isArray(data.items) ? data.items : undefined,
          links: Array.isArray(data.links) ? data.links : undefined,
          socials: data.socials,
          socialsAt: data.socialsAt,
        },
        { entitlements },
      );
      if (result.state !== "ready") {
        throw new Error(result.state === "invalid" ? result.error : "Add at least one link.");
      }
      title = result.title;
      links = result.data.links;
      sources = result.sources;
      payload = result.data;
    } else {
      const result = sanitizeContact(data.contact ?? {}, { entitlements });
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
    const coverFound = new Set(Array.isArray(data.coverFound) ? data.coverFound.map(String) : []);
    // A website and a few links at most; anything beyond is ignored.
    const contactCoverUploads = new Map<string, { bytes: Uint8Array; mime: string }>();
    if (kind === "contact") {
      for (const [key, value] of Object.entries(data.contactCoverUploads ?? {}).slice(0, 16)) {
        const image = decodeImageDataUrl(value);
        if (!image) throw new Error("Use a PNG, JPG, or WebP cover image.");
        contactCoverUploads.set(key, image);
      }
    }
    const bannerUpload =
      data.bannerUpload === undefined ? undefined : decodeImageDataUrl(data.bannerUpload);
    if (bannerUpload === null) throw new Error("Use a PNG, JPG, or WebP banner photo.");
    const photoUpload =
      kind === "contact" && data.photoUpload !== undefined
        ? decodeImageDataUrl(data.photoUpload)
        : undefined;
    if (photoUpload === null) throw new Error("Use a PNG, JPG, or WebP photo.");

    const sql = await db();

    let id: string;
    let storedTheme: ThemeSettings | null = null;
    if (data.id) {
      const owned = await ownedCreation(sql, data.id, libraryId);
      if (!owned || owned.kind !== kind) {
        throw new Error("This page belongs to a different passcode.");
      }
      if (baseRevision !== null && owned.revision !== baseRevision) {
        throw new Error(CONFLICT_MESSAGE);
      }
      id = data.id;
      storedTheme = parseTheme(owned.theme);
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

    let photoImageId: string | null = null;
    if (kind === "contact") {
      const contact = payload as ContactData;
      photoImageId = photoUpload
        ? await insertImage(sql, libraryId, id, photoUpload)
        : keep(contact.photoImageId);
      // Covers (bento): only images of this page are kept; new ones are
      // fetched only when the bento layout shows them, so list saves stay fast.
      const website: CoverTarget = {
        url: contact.website,
        imageId: keep(contact.websiteImageId),
        previewFor: contact.websitePreviewFor,
        crop: contact.websiteCrop,
        ratio: contact.websiteRatio,
      };
      const contactLinks = contact.links.map((link) => ({ ...link, imageId: keep(link.imageId) }));
      // Covers found by Find again: stored now, and kept as found for this address.
      const targets: [string, CoverTarget][] = [
        ...(contact.website ? [["website", website] as [string, CoverTarget]] : []),
        ...contactLinks.map((link): [string, CoverTarget] => [link.id, link]),
      ];
      for (const [key, target] of targets) {
        const image = contactCoverUploads.get(key);
        if (!image) continue;
        target.imageId = await insertImage(sql, libraryId, id, image);
        target.previewFor = target.url;
      }
      if (layout === "bento") {
        await resolveAutoCovers(sql, libraryId, id, [
          ...(contact.website ? [website] : []),
          ...contactLinks,
        ]);
      }
      payload = {
        ...contact,
        photoImageId,
        websiteImageId: website.imageId,
        websitePreviewFor: website.previewFor,
        websiteCrop: website.imageId ? website.crop : undefined,
        websiteRatio: website.imageId ? website.ratio : undefined,
        links: contactLinks,
      };
    }

    if (kind === "links") {
      for (const [index, link] of links.entries()) {
        const upload = coverUploads.get(sources[index] ?? -1);
        if (upload) {
          // Found by Find again: still an automatic cover, for this address.
          const found = coverFound.has(String(sources[index]));
          link.imageSource = found ? "auto" : "upload";
          link.previewFor = found ? link.url : null;
          link.imageId = await insertImage(sql, libraryId, id, upload);
        } else if (link.imageId && !existing.has(link.imageId)) {
          link.imageId = null;
          if (link.imageSource === "upload") link.imageSource = "auto";
        }
      }
      await resolveAutoCovers(sql, libraryId, id, links);
      // Items carry copies of the links: refresh them with the settled covers.
      const byId = new Map(links.map((link) => [link.id, link]));
      const linksData = payload as LinksData;
      payload = {
        ...linksData,
        links,
        items: linksData.items.map((item) =>
          item.type === "link" ? { type: "link" as const, ...(byId.get(item.id) ?? item) } : item,
        ),
      };
    }

    // The theme is stored as chosen (sanitized); the plan's limits apply when
    // the page is shown, so a lapsed plan keeps the creator's choices.
    // Its banner may only be an image of this page, or a new upload.
    const theme = data.theme === undefined ? null : sanitizeTheme(data.theme);
    let bannerImageId: string | null = null;
    if (theme) {
      if (bannerUpload && entitlementsFor(libraryId).banner) {
        bannerImageId = await insertImage(sql, libraryId, id, bannerUpload);
        // Every setting is re-checked (sanitizeBanner); unknown values fall back to defaults.
        theme.banner = sanitizeBanner({
          focus: data.bannerFocus,
          ...(data.bannerStyle && typeof data.bannerStyle === "object" ? data.bannerStyle : {}),
          imageId: bannerImageId,
        });
      } else if (theme.banner && existing.has(theme.banner.imageId)) {
        bannerImageId = theme.banner.imageId;
      } else {
        delete theme.banner;
      }
    } else {
      // No theme sent (an older studio): the stored banner stays, so must its image.
      bannerImageId = keep(storedTheme?.banner?.imageId);
    }

    const referenced = [
      logoImageId,
      bannerImageId,
      photoImageId,
      ...links.map((link) => link.imageId),
      ...(kind === "contact"
        ? [
            (payload as ContactData).websiteImageId,
            ...(payload as ContactData).links.map((link) => link.imageId),
          ]
        : []),
    ].filter((value): value is string => Boolean(value));
    const themeJson = theme ? serializeTheme(theme) : null;
    // The revision is checked again here: another save may have landed while
    // this one fetched covers.
    const updated = await sql<{ revision: number }>`
      update creations
      set title = ${title},
          layout = ${layout},
          data = ${kind === "links" ? serializeLinksData(payload as LinksData) : JSON.stringify(payload)},
          logo_image_id = ${logoImageId},
          theme = coalesce(${themeJson}::text, theme),
          revision = revision + 1,
          updated_at = now()
      where id = ${id}
        and (${data.id ? baseRevision : null}::int is null or revision = ${data.id ? baseRevision : null}::int)
      returning revision
    `;
    const revision = updated[0]?.revision;
    if (revision === undefined) {
      // Refused: the images this save stored (new uploads and covers, never
      // ones the page already had) would be shown by nothing.
      const added = referenced.filter((imageId) => !existing.has(imageId));
      if (added.length > 0) {
        await sql`
          delete from images where creation_id = ${id} and id = any(${added}::text[])
        `;
        await removeImageObjects(added);
      }
      throw new Error(CONFLICT_MESSAGE);
    }
    // Drop images this creation no longer shows (replaced or removed).
    const dropped = await sql<{ id: string }>`
      delete from images
      where creation_id = ${id} and not (id = any(${referenced}::text[]))
      returning id
    `;
    await removeImageObjects(dropped.map((row) => row.id));
    // Saving is use: accounts nobody uses expire later (plans/master-plan.md D7).
    await sql`update libraries set last_active_at = now() where id = ${libraryId}`;

    return {
      id,
      path: creationPath(kind, id),
      logoImageId,
      bannerImageId,
      photoImageId,
      links,
      contactCovers: kind === "contact" ? contactCovers(payload as ContactData) : null,
      revision: Number(revision),
    };
  });

// ---------- covers on request

export const COVER_FIND_LIMIT_MESSAGE =
  "You can look for covers 5 times in 5 minutes. Try again in a few minutes.";

export type FindCoverResult =
  | { state: "found"; dataUrl: string }
  | { state: "none" }
  /** Not signed in: the cover is found when the page is saved. */
  | { state: "signed-out" };

/**
 * Find again: the preview image of an address, right away, as a data URL
 * the studio treats like an upload. Counted per account (DB_LIMITS.coverFind),
 * found or not; covers found while saving don't count.
 */
export const findCover = createServerFn({ method: "POST" })
  .validator((input: { url: string }) => input)
  .handler(async ({ data }): Promise<FindCoverResult> => {
    await assertSameOrigin();
    const current = await session();
    if (!current) return { state: "signed-out" };
    const url = normalizeLinkUrl(String(data.url ?? "").trim());
    if (!url) throw new Error("Check the web address first.");
    const { enforceLimit } = await import("@/lib/guard.server");
    await enforceLimit("cover-find", DB_LIMITS.coverFind, COVER_FIND_LIMIT_MESSAGE, current.libraryId);
    const { fetchLinkPreview } = await import("@/lib/link-preview.server");
    const image = await fetchLinkPreview(url, 6000);
    if (!image) return { state: "none" };
    return {
      state: "found",
      dataUrl: `data:${image.mime};base64,${Buffer.from(image.bytes).toString("base64")}`,
    };
  });

// ---------- public read

export type PublicCreation =
  | {
      kind: "links";
      title: string;
      layout: PageLayout;
      logoImageId: string | null;
      data: LinksData;
      /** The theme in effect: the owner's choices within their plan. */
      theme: ThemeSettings;
      /** The company the owner is verified as, for the badge (plans/protected-names.md). */
      verifiedOrg?: string | null;
      /** /l/<id> only: the /@name address when this is an indexable Home page. */
      homeCanonical?: string | null;
    }
  | {
      kind: "contact";
      title: string;
      layout: PageLayout;
      logoImageId: string | null;
      data: ContactData;
      theme: ThemeSettings;
      verifiedOrg?: string | null;
      homeCanonical?: string | null;
    };

type CreationRow = {
  id: string;
  kind: CreationKind;
  title: string;
  layout: string;
  data: string;
  logo_image_id: string | null;
  updated_at: string | Date;
  library_id?: string;
  theme?: string;
};

function toPublic(row: CreationRow): PublicCreation | null {
  const layout = layoutFor(row.kind, row.layout);
  const logoImageId = isImageId(row.logo_image_id) ? row.logo_image_id : null;
  // Re-validated on every read, then limited to what the owner's plan allows.
  const entitlements = entitlementsFor(row.library_id ?? null);
  const theme = applyEntitlements(parseTheme(row.theme), entitlements);
  if (row.kind === "links") {
    const data = parseLinksData(row.data, entitlements);
    if (data.links.length === 0 && data.socials.length === 0) return null;
    return { kind: "links", title: row.title.trim(), layout, logoImageId, data, theme };
  }
  const data = parseContactData(row.data, entitlements);
  if (!data) return null;
  return { kind: "contact", title: row.title.trim(), layout, logoImageId, data, theme };
}

export const getPublicCreation = createServerFn({ method: "GET" })
  .validator((input: { id: string; kind: CreationKind }) => input)
  .handler(async ({ data }): Promise<PublicCreation | null> => {
    if (!isCreationId(data.id)) return null;
    const { publicCreationRow } = await import("@/lib/public-creation");
    // One query: the page and its owner's Verified badge.
    const row = await publicCreationRow(await db(), data.id);
    if (!row || row.kind !== data.kind) return null;
    const page = toPublic(row);
    if (page) {
      page.verifiedOrg = row.verified_org;
      // A Home page's own address points search engines at /@name (D11).
      page.homeCanonical =
        row.home_of && row.home_indexable ? `${await publicSiteOrigin()}/@${row.home_of}` : null;
    }
    return page;
  });

// ---------- Home pages (/@name) and permanent codes (/h/<code>)

/**
 * The main domain's origin for canonical links: IMPRINT_PUBLIC_SITE_URL, else
 * this request's (with `studio.` dropped), as in single-host dev and previews.
 */
async function publicSiteOrigin(): Promise<string> {
  const { readEnv } = await import("@/lib/env.server");
  const configured = readEnv("IMPRINT_PUBLIC_SITE_URL")?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const { getRequest } = await import("@tanstack/react-start/server");
  const { publicOriginFrom } = await import("@/lib/hosts");
  return publicOriginFrom(new URL(getRequest().url).origin);
}

export type HomeMissingReason = "unknown" | "no-home" | "unavailable" | "gone";

export type HomeSettingsResult = {
  homeId: string | null;
  homeCode: string | null;
  indexable: boolean;
};

export type HomeView =
  | {
      /** The name was asked for in another spelling: send the visitor to the stored one. */
      state: "redirect";
      username: string;
    }
  | {
      state: "home";
      /** The Home page's id (analytics and the Link Hub's saved layout use it). */
      id: string;
      page: Extract<PublicCreation, { kind: "links" }>;
      username: string | null;
      /** Absolute /@name address, when the account has a name. */
      canonical: string | null;
      /** Whether search engines may index it (live, and the owner allows it). */
      indexable: boolean;
      /** "@name has a new owner since …", for 30 days after a change of owner. */
      newOwnerSince: string | null;
    }
  | { state: "missing"; reason: HomeMissingReason; username: string | null };

async function homeView(
  lookup: import("@/lib/public-creation").HomeLookup,
  fallbackUsername: string | null,
): Promise<HomeView> {
  if (!lookup.found) {
    return { state: "missing", reason: lookup.reason, username: fallbackUsername };
  }
  const { row } = lookup;
  const page = toPublic(row);
  if (!page || page.kind !== "links") {
    return { state: "missing", reason: "no-home", username: row.username ?? fallbackUsername };
  }
  page.verifiedOrg = row.verified_org;
  const { newOwnerSince } = await import("@/lib/home-pages");
  const since = newOwnerSince(row.owner_since, row.had_previous_owner, new Date());
  const canonical = row.username ? `${await publicSiteOrigin()}/@${row.username}` : null;
  return {
    state: "home",
    id: row.id,
    page,
    username: row.username,
    canonical,
    indexable: Boolean(canonical) && row.home_indexable,
    newOwnerSince: since ? since.toISOString() : null,
  };
}

/**
 * /@name. The name's shape is checked before any query. Lookups go by key, so
 * "/@John_Doe" and "/@johndoe" find "john-doe" and are sent to that spelling.
 */
export const getHomeByUsername = createServerFn({ method: "GET" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<HomeView> => {
    const asked = String(data.username ?? "").slice(0, 64);
    const normalized = normalizeUsername(asked);
    if (!isStoredUsernameShape(normalized)) {
      return { state: "missing", reason: "unknown", username: null };
    }
    const { homeByUsername } = await import("@/lib/public-creation");
    const lookup = await homeByUsername(await db(), usernameKey(normalized));
    const stored = lookup.found ? lookup.row.username : null;
    if (stored && stored !== asked) return { state: "redirect", username: stored };
    return homeView(lookup, normalized);
  });

/** /h/<code>: what a Home page's QR code opens. The code's shape is checked first. */
export const getHomeByCode = createServerFn({ method: "GET" })
  .validator((input: { code: string }) => input)
  .handler(async ({ data }): Promise<HomeView> => {
    const { homeByCode } = await import("@/lib/public-creation");
    const { isCodeShape } = await import("@/lib/home-pages");
    const code = String(data.code ?? "").toLowerCase();
    if (!isCodeShape(code)) return { state: "missing", reason: "unknown", username: null };
    return homeView(await homeByCode(await db(), code), null);
  });

async function homeOwner() {
  await assertSameOrigin();
  const { requireActiveSession } = await import("@/lib/session.server");
  const current = await requireActiveSession(LOCKED_MESSAGE);
  const { enforceLimit } = await import("@/lib/guard.server");
  await enforceLimit(
    "home-settings",
    DB_LIMITS.homeSettings,
    "Too many changes. Try again later.",
    current.libraryId,
  );
  return current;
}

/** Pick (or clear, with null) the Link Hub /@name shows. */
export const setHomePage = createServerFn({ method: "POST" })
  .validator((input: { id: string | null }) => input)
  .handler(async ({ data }): Promise<HomeSettingsResult> => {
    const id = data.id === null ? null : String(data.id ?? "");
    if (id !== null && !isCreationId(id)) throw new Error("This page doesn't exist.");
    const current = await homeOwner();
    const sql = await db();
    const { homeSettings, setHomeCreation } = await import("@/lib/home-pages");
    const result = await setHomeCreation(sql, current.libraryId, id);
    if (result === "not-found") throw new Error("This page belongs to a different passcode.");
    if (result === "not-links") {
      throw new Error("Only a Link Hub can be your Home page. Contact pages stay private.");
    }
    return homeSettings(sql, current.libraryId);
  });

/** "Hide from search engines" for the Home page (D11: indexable by default). */
export const setHomeIndexable = createServerFn({ method: "POST" })
  .validator((input: { indexable: boolean }) => input)
  .handler(async ({ data }): Promise<HomeSettingsResult> => {
    const current = await homeOwner();
    const sql = await db();
    const { homeSettings, setHomeIndexable: setIndexable } = await import("@/lib/home-pages");
    await setIndexable(sql, current.libraryId, data.indexable === true);
    return homeSettings(sql, current.libraryId);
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
  | {
      unlocked: false;
      /** Whether "Lost your passcode?" can offer email (mail is set up). */
      emailRecovery: boolean;
    }
  | {
      unlocked: true;
      /** Null for libraries made before usernames, until one is claimed. */
      username: string | null;
      expiresAt: number;
      creations: LibraryItem[];
      /** The Home page (/@name), its permanent code (/h/<code>) and search setting. */
      home: HomeSettingsResult;
    };

export const getLibrary = createServerFn({ method: "GET" }).handler(
  async (): Promise<LibraryState> => {
    const current = await session();
    if (!current) {
      const { emailFeaturesEnabled } = await import("@/lib/mail.server");
      return { unlocked: false, emailRecovery: emailFeaturesEnabled() };
    }
    const sql = await db();
    const rows = await sql<CreationRow>`
      select id, kind, title, layout, data, logo_image_id, updated_at
      from creations where library_id = ${current.libraryId}
      order by updated_at desc
      limit 200
    `;
    const { homeSettings } = await import("@/lib/home-pages");
    return {
      unlocked: true,
      username: current.username,
      expiresAt: current.expiresAt,
      home: await homeSettings(sql, current.libraryId),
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
    const { findByPasscode } = await import("@/lib/account-security");
    const { passcodePepper } = await import("@/lib/secrets.server");
    const library = await findByPasscode(sql, normalized, passcodePepper());
    if (!library || (username && usernameKey(library.username ?? "") !== usernameKey(username))) {
      throw new Error(mismatch);
    }
    // The passcode works, so an email recovery in flight wasn't the owner's.
    const { cancelEmailRecovery } = await import("@/lib/account-email");
    if (await cancelEmailRecovery(sql, library.id)) {
      const { logSecurityEvent } = await import("@/lib/security-events.server");
      await logSecurityEvent(sql, library.id, "email_recovery_cancelled");
    }
    // Unlocking is use too; written at most hourly, to save writes.
    await sql`
      update libraries set last_active_at = now()
      where id = ${library.id} and last_active_at < now() - interval '1 hour'
    `;
    const { startSession } = await import("@/lib/session.server");
    return {
      expiresAt: startSession(library.id, library.sessionVersion),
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

/** `revision`: send it back with the next save, so edits elsewhere aren't overwritten. */
export type EditableCreation = PublicCreation & { id: string; revision: number };

export const getCreationForEdit = createServerFn({ method: "GET" })
  .validator((input: { id: string }) => input)
  .handler(async ({ data }): Promise<EditableCreation> => {
    const current = await session();
    if (!current) throw new Error(LOCKED_MESSAGE);
    if (!isCreationId(data.id)) throw new Error("This page doesn't exist.");
    const sql = await db();
    const rows = await sql<CreationRow & { library_id: string; revision: number }>`
      select id, library_id, kind, title, layout, data, logo_image_id, theme, updated_at, revision
      from creations where id = ${data.id}
    `;
    const row = rows[0];
    if (!row || row.library_id !== current.libraryId) {
      throw new Error("This page belongs to a different passcode.");
    }
    const creation = toPublic(row);
    if (!creation) throw new Error("This page can't be opened for editing.");
    // The owner edits their own choices, including any their plan doesn't show.
    return {
      ...creation,
      id: row.id,
      theme: parseTheme(row.theme),
      revision: Number(row.revision),
    };
  });

export const deleteCreation = createServerFn({ method: "POST" })
  .validator((input: { id: string }) => input)
  .handler(async ({ data }) => {
    await assertSameOrigin();
    const current = await session();
    if (!current) throw new Error(LOCKED_MESSAGE);
    if (!canWrite(current.state)) throw new Error(readOnlyMessage(current.state));
    if (!isCreationId(data.id)) throw new Error("This page doesn't exist.");
    const sql = await db();
    // Images go with it: the rows cascade, the bytes have to be listed first.
    const imageRows = await sql<{ id: string }>`
      select images.id from images
      join creations on creations.id = images.creation_id
      where creations.id = ${data.id} and creations.library_id = ${current.libraryId}
    `;
    await sql`
      delete from creations
      where id = ${data.id} and library_id = ${current.libraryId}
    `;
    await removeImageObjects(imageRows.map((row) => row.id));
    return { ok: true };
  });
