import { EMAIL_PATTERN, URL_MAX, normalizeLinkUrl } from "./addresses.ts";
import { sanitizeCrop, sanitizeRatio, type ImageCrop } from "./crop.ts";
import { FREE_ENTITLEMENTS, type Entitlements } from "./entitlements.ts";
import { isImageId } from "./images.ts";
import { cleanPhoneCountry, formatPhone, phoneProblem, type CountryCode } from "./phone.ts";
import {
  CREATION_ID_LENGTH,
  ID_ALPHABET,
  ITEM_ID_LENGTH,
  isCreationId,
  isItemId,
  isPageLayout,
  linkHost,
  mapsUrl,
  visibleItems,
} from "./page-view.ts";
import { clipGraphemes, normalizeText } from "./text.ts";
import type { VCardPayload } from "./qr.ts";
import {
  parseSocials,
  sanitizeSocials,
  socialName,
  socialUrl,
  type SocialProfile,
} from "./socials.ts";

export { EMAIL_PATTERN, URL_MAX, normalizeLinkUrl };
// Kept here for the studio and the server; public pages import them from page-view.ts.
export {
  CREATION_ID_LENGTH,
  ITEM_ID_LENGTH,
  isCreationId,
  isItemId,
  isPageLayout,
  linkHost,
  mapsUrl,
  visibleItems,
};

/**
 * Creations are the public pages a QR can open: a page of links (/l/<id>) or
 * a contact page (/c/<id>). Everything here is pure and shared by the studio,
 * the server functions and the public pages.
 */
/** Links on a free page (plans set their own limit through entitlements). */
export const LINK_MAX = FREE_ENTITLEMENTS.maxLinks;
export const LABEL_MAX = 40;
export const TITLE_MAX = 48;
export const BIO_MAX = 240;
export const HEADER_MAX = 40;
export const TEXT_BLOCK_MAX = 240;
export const NAME_MAX = 80;
export const ORG_MAX = 80;
export const PHONE_MAX = 32;
export const EMAIL_MAX = 120;

/** Upload sizes: data-URL characters, enforced again on the server. */
export const LOGO_UPLOAD = { max: 512, maxChars: 260_000 } as const;
export const COVER_UPLOAD = { max: 640, maxChars: 320_000 } as const;
/** The page photo: full width on desktops, or behind the whole page (page themes). */
export const BANNER_UPLOAD = { max: 1920, maxChars: 700_000 } as const;
/** A contact's portrait: JPEG, so it can travel inside "Save contact". */
export const PHOTO_UPLOAD = { max: 512, maxChars: 200_000, jpeg: true } as const;

export type CreationKind = "links" | "contact";
/** Link cards: a list, cover cards, or a bento grid of mixed-size tiles. */
export type PageLayout = "simple" | "visual" | "bento";
export const PAGE_LAYOUTS: PageLayout[] = ["simple", "visual", "bento"];
/** Contact pages are a list or a bento grid (cover cards don't suit phone rows). */
export const CONTACT_LAYOUTS: PageLayout[] = ["simple", "bento"];

/**
 * `auto`: Identicuz fetches the link's preview image (`previewFor` records which
 * URL it was fetched for). `upload`: the creator's own cover. `none`: no image.
 */
export type ImageSource = "auto" | "upload" | "none";

export type LinkItem = {
  /** Stable name for the link, so a tap is counted on the right one. */
  id: string;
  label: string;
  url: string;
  imageId: string | null;
  imageSource: ImageSource;
  previewFor: string | null;
  /** Shown larger, on the accent color. */
  featured: boolean;
  /** The cover's visible area (lib/crop.ts) and the cover's ratio it needs. */
  crop?: ImageCrop;
  ratio?: number;
};

export type HeaderItem = { type: "header"; id: string; text: string };
export type TextItem = { type: "text"; id: string; text: string };
export type LinkEntry = { type: "link" } & LinkItem;
/** What a Link Hub shows, in order: links, section headers, short texts. */
export type PageItem = LinkEntry | HeaderItem | TextItem;

export type SocialsPosition = "top" | "bottom";

export type LinksData = {
  bio: string;
  items: PageItem[];
  /** The page's links in order (the link items of `items`). */
  links: LinkItem[];
  socials: SocialProfile[];
  /** The icon row: under the bio, or above the footer. */
  socialsAt: SocialsPosition;
};

export const PHONE_LABELS = ["mobile", "work", "home"] as const;
export type PhoneLabel = (typeof PHONE_LABELS)[number];
export const EMAIL_LABELS = ["work", "home", "other"] as const;
export type EmailLabel = (typeof EMAIL_LABELS)[number];

export type ContactPhone = {
  label: PhoneLabel;
  /** As the page shows it ("(567) 345-6789", "+44 20 7946 0018"). */
  value: string;
  /** The number to dial, E.164 ("+15673456789"); absent when it couldn't be read. */
  tel?: string;
  /** The country it belongs to (ISO 3166, "IN"), for its flag; absent when unknown. */
  country?: CountryCode;
};
export type ContactEmail = { label: EmailLabel; value: string };
/**
 * An extra link on a contact page ("Book a call"). Its cover is found
 * automatically for the bento layout; `previewFor` records the address it was
 * fetched for, so a changed address fetches again.
 */
export type ContactLink = {
  id: string;
  label: string;
  url: string;
  imageId: string | null;
  previewFor: string | null;
  /** The cover's visible area and ratio, when one was chosen. */
  crop?: ImageCrop;
  ratio?: number;
};

export type ContactData = {
  name: string;
  org: string;
  /**
   * The first phone and email, kept beside the lists so a previous version
   * (one phone, one email) still reads the page during a deploy.
   */
  phone: string;
  email: string;
  website: string;
  /** The website's cover (bento layout), and the address it was found for. */
  websiteImageId: string | null;
  websitePreviewFor: string | null;
  websiteCrop?: ImageCrop;
  websiteRatio?: number;
  pronouns: string;
  jobTitle: string;
  note: string;
  /** Up to three lines, shown with "Open in Maps". */
  address: string;
  phones: ContactPhone[];
  emails: ContactEmail[];
  links: ContactLink[];
  socials: SocialProfile[];
  /** A portrait, shown in a circle; the logo stays the organization's mark. */
  photoImageId: string | null;
  /** The portrait's visible area and ratio, when one was chosen. */
  photoCrop?: ImageCrop;
  photoRatio?: number;
};

export type LinkDraft = {
  type?: "link";
  id?: string;
  label: string;
  url: string;
  imageId?: string | null;
  imageSource?: ImageSource;
  previewFor?: string | null;
  featured?: boolean;
  crop?: unknown;
  ratio?: unknown;
};

export type ItemDraft = LinkDraft | { type: "header" | "text"; id?: string; text: string };


export function randomId(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ID_ALPHABET[bytes[i]! % ID_ALPHABET.length];
  }
  return out;
}

export function creationPath(kind: CreationKind, id: string): string {
  return kind === "links" ? `/l/${id}` : `/c/${id}`;
}

export function cleanLabel(value: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are stripped on purpose.
  return normalizeText(value).replace(/[\r\n\u0000]/g, " ").replace(/\s+/g, " ").trim();
}

/** Plain text that keeps line breaks (at most one blank line), drops controls. */
export function cleanText(value: string, max: number): string {
  const cleaned = normalizeText(value)
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex -- control characters are stripped on purpose.
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return clipGraphemes(cleaned, max).trim();
}

export function cleanBio(value: string): string {
  return cleanText(value, BIO_MAX);
}

function cleanImageSource(value: unknown): ImageSource {
  return value === "upload" || value === "none" ? value : "auto";
}

function cleanLink(row: LinkDraft, url: string, label: string): Omit<LinkItem, "id" | "featured"> {
  const source = cleanImageSource(row.imageSource);
  const imageId = source !== "none" && isImageId(row.imageId) ? row.imageId : null;
  const previewFor =
    source === "auto" && typeof row.previewFor === "string" ? row.previewFor : null;
  return { label, url, imageId, imageSource: source, previewFor, ...cleanArea(row.crop, row.ratio) };
}

/** A visible area with the ratio it needs, or nothing (both or neither). */
export function cleanArea(crop: unknown, ratio: unknown): { crop?: ImageCrop; ratio?: number } {
  const cleanRatio = sanitizeRatio(ratio);
  const cleanCrop = cleanRatio ? sanitizeCrop(crop) : undefined;
  return cleanRatio && cleanCrop ? { crop: cleanCrop, ratio: cleanRatio } : {};
}

export type LinksSanitize =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  | {
      state: "ready";
      title: string;
      data: LinksData;
      /** For each kept link, the index of the draft row it came from. */
      sources: number[];
      unfinished: boolean;
    };

type SanitizeOptions = {
  entitlements?: Entitlements;
  /** Names items that arrive without a usable id. */
  newId?: () => string;
  /**
   * `save` (a creator's draft): problems are errors to show. `read` (stored
   * data): anything odd or over the plan's limits is left off instead, so a
   * page never disappears because a limit changed.
   */
  mode?: "save" | "read";
};

/** Ids in order of appearance, for items stored before ids existed. */
function sequentialIds(): () => string {
  let n = 0;
  return () => `item${String((n += 1)).padStart(4, "0")}`;
}

export function sanitizeLinksPage(
  input: {
    title: string;
    bio?: string;
    items?: readonly ItemDraft[];
    /** Pages saved before items: a plain list of links. */
    links?: readonly LinkDraft[];
    socials?: unknown;
    socialsAt?: unknown;
  },
  options: SanitizeOptions = {},
): LinksSanitize {
  const entitlements = options.entitlements ?? FREE_ENTITLEMENTS;
  const newId = options.newId ?? (() => randomId(ITEM_ID_LENGTH));
  const reading = options.mode === "read";
  const title = clipGraphemes(cleanLabel(String(input.title ?? "")), TITLE_MAX);
  const bio = cleanBio(String(input.bio ?? ""));
  const rows: readonly ItemDraft[] = Array.isArray(input.items)
    ? input.items
    : Array.isArray(input.links)
      ? input.links
      : [];

  const items: PageItem[] = [];
  const links: LinkItem[] = [];
  const sources: number[] = [];
  const seen = new Set<string>();
  let headers = 0;
  let texts = 0;
  let featured = 0;
  let unfinished = false;

  const idFor = (value: unknown) => {
    let id = isItemId(value) && !seen.has(value) ? value : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    return id;
  };

  for (const [index, raw] of rows.entries()) {
    const row = (raw ?? {}) as ItemDraft;
    if (row.type === "header" || row.type === "text") {
      const header = row.type === "header";
      const text = header
        ? clipGraphemes(cleanLabel(String(row.text ?? "")), HEADER_MAX)
        : cleanText(String(row.text ?? ""), TEXT_BLOCK_MAX);
      if (!text) continue;
      const count = header ? (headers += 1) : (texts += 1);
      const max = header ? entitlements.maxHeaders : entitlements.maxTextBlocks;
      if (count > max) {
        if (reading) continue;
        return {
          state: "invalid",
          error: header
            ? `Use at most ${max} section headers.`
            : `Use at most ${max} text blocks.`,
        };
      }
      items.push({ type: row.type, id: idFor(row.id), text });
      continue;
    }

    const link = row as LinkDraft;
    const label = clipGraphemes(cleanLabel(String(link.label ?? "")), LABEL_MAX);
    const rawUrl = String(link.url ?? "").trim();
    if (!label && !rawUrl) continue;
    if (!label || !rawUrl) {
      unfinished = true;
      continue;
    }
    const url = normalizeLinkUrl(rawUrl);
    if (!url) {
      if (reading) continue;
      return { state: "invalid", error: `“${label}” needs a normal web address.` };
    }
    if (links.length >= entitlements.maxLinks) {
      if (reading) continue;
      return { state: "invalid", error: `Use at most ${entitlements.maxLinks} links.` };
    }
    const isFeatured = link.featured === true && featured < entitlements.maxFeatured;
    if (isFeatured) featured += 1;
    const item: LinkItem = { id: idFor(link.id), ...cleanLink(link, url, label), featured: isFeatured };
    links.push(item);
    items.push({ type: "link", ...item });
    sources.push(index);
  }

  let socials: SocialProfile[];
  if (reading) {
    socials = parseSocials(input.socials, entitlements.maxSocials).filter((profile) => {
      if (seen.has(profile.id)) return false;
      seen.add(profile.id);
      return true;
    });
  } else {
    const result = sanitizeSocials(input.socials, entitlements.maxSocials, newId);
    if (result.state === "invalid") return result;
    // One id space per page: a profile can't share an id with an item.
    socials = result.socials.map((profile) => ({ ...profile, id: idFor(profile.id) }));
  }
  const socialsAt: SocialsPosition = input.socialsAt === "bottom" ? "bottom" : "top";

  if (links.length === 0 && socials.length === 0) {
    return unfinished && !reading
      ? { state: "invalid", error: "Add a label and a web address for each link." }
      : { state: "empty" };
  }
  return {
    state: "ready",
    title,
    data: { bio, items, links, socials, socialsAt },
    sources,
    unfinished,
  };
}

/** Something a visitor can tap, as analytics records it. */
export type PageTarget = { id: string; label: string; url: string };

/** Every tappable item on a Link Hub: its links, then its social profiles. */
export function linksTargets(data: LinksData): PageTarget[] {
  return [
    ...data.links.map((link) => ({ id: link.id, label: link.label, url: link.url })),
    ...data.socials.map((profile) => ({
      id: profile.id,
      label: socialName(profile.platform),
      url: socialUrl(profile),
    })),
  ];
}

const PHONE = /^[0-9+()./\-\s]{3,}$/;

/** E.164: "+" and up to 15 digits, never starting with 0. */
const E164 = /^\+[1-9]\d{6,14}$/;

/**
 * A stored number's dialable form and country, when it was saved with both
 * (sanitizeContact worked them out then): read back without parsing again.
 * Read mode only: anything sent in to be saved is always worked out afresh.
 */
function savedPhone(
  row: { tel?: unknown; country?: unknown } | undefined,
): { tel: string; country: CountryCode } | null {
  const tel = row?.tel;
  const country = row?.country;
  if (typeof tel !== "string" || !E164.test(tel)) return null;
  if (typeof country !== "string" || cleanPhoneCountry(country) !== country) return null;
  return { tel, country: country as CountryCode };
}

export const PRONOUNS_MAX = 40;
export const JOB_TITLE_MAX = 80;
export const NOTE_MAX = 240;
export const ADDRESS_MAX = 160;

export type ContactSanitize =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  | { state: "ready"; title: string; data: ContactData };

/** What a contact draft or a stored page may hold (both shapes, before checks). */
export type ContactInput = Partial<
  Omit<
    ContactData,
    | "phones"
    | "emails"
    | "links"
    | "socials"
    | "websiteImageId"
    | "websitePreviewFor"
    | "websiteCrop"
    | "websiteRatio"
    | "photoCrop"
    | "photoRatio"
  >
> & {
  /** Each number's country, for numbers without "+"; `tel` sent in is ignored (worked out). */
  phones?: readonly { label?: unknown; value?: unknown; country?: unknown; tel?: unknown }[];
  /** The one country for every number, as pages briefly stored it. */
  phoneCountry?: unknown;
  emails?: readonly { label?: unknown; value?: unknown }[];
  links?: readonly {
    id?: unknown;
    label?: unknown;
    url?: unknown;
    imageId?: unknown;
    previewFor?: unknown;
    crop?: unknown;
    ratio?: unknown;
  }[];
  socials?: unknown;
  websiteImageId?: unknown;
  websitePreviewFor?: unknown;
  websiteCrop?: unknown;
  websiteRatio?: unknown;
  photoCrop?: unknown;
  photoRatio?: unknown;
};

/** A found cover, kept only while it belongs to this address. */
function cleanCover(
  imageId: unknown,
  previewFor: unknown,
  url: string,
): { imageId: string | null; previewFor: string | null } {
  if (previewFor !== url) return { imageId: null, previewFor: null };
  return { imageId: isImageId(imageId) ? imageId : null, previewFor: url };
}

function oneOf<T extends string>(list: readonly T[], value: unknown, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

/** Up to three lines of plain text. */
function cleanAddress(value: string): string {
  return cleanText(value, ADDRESS_MAX).split("\n").filter(Boolean).slice(0, 3).join("\n");
}

export function sanitizeContact(input: ContactInput, options: SanitizeOptions = {}): ContactSanitize {
  const entitlements = options.entitlements ?? FREE_ENTITLEMENTS;
  const newId = options.newId ?? (() => randomId(ITEM_ID_LENGTH));
  const reading = options.mode === "read";
  const fail = (error: string): ContactSanitize => ({ state: "invalid", error });

  const name = clipGraphemes(cleanLabel(String(input.name ?? "")), NAME_MAX);
  const org = clipGraphemes(cleanLabel(String(input.org ?? "")), ORG_MAX);
  const pronouns = clipGraphemes(cleanLabel(String(input.pronouns ?? "")), PRONOUNS_MAX);
  const jobTitle = clipGraphemes(cleanLabel(String(input.jobTitle ?? "")), JOB_TITLE_MAX);
  const note = cleanText(String(input.note ?? ""), NOTE_MAX);
  const address = cleanAddress(String(input.address ?? ""));
  const rawWebsite = String(input.website ?? "").trim();
  // Pages saved before the lists: one phone, one email.
  const phoneRows = Array.isArray(input.phones)
    ? input.phones
    : [{ label: "mobile", value: input.phone ?? "", country: undefined, tel: undefined }];
  const emailRows = Array.isArray(input.emails)
    ? input.emails
    : [{ label: "work", value: input.email ?? "" }];

  // Numbers are written the same way on every save, by the studio or an
  // agent (lib/phone.ts), and a number nobody could call is refused with the
  // reason. A saved number is read back as it was saved; only pages saved
  // before numbers had a dialable form are formatted again on read.
  const phones: ContactPhone[] = [];
  for (const row of phoneRows) {
    const text = cleanLabel(String(row?.value ?? ""));
    if (!text) continue;
    const given = cleanPhoneCountry(row?.country ?? input.phoneCountry);
    if (!reading) {
      // Why it can't be saved, in words ("Area code 955 isn't in use",
      // "Extensions can't be saved yet"), before the general shape rule below.
      const problem = phoneProblem(text, given);
      if (problem) return fail(problem);
    }
    if (text.length > PHONE_MAX || !PHONE.test(text)) {
      if (reading) continue;
      return fail("Use digits, spaces, and + ( ) - for the phone.");
    }
    if (phones.length >= entitlements.maxPhones) {
      if (reading) continue;
      return fail(`Use at most ${entitlements.maxPhones} phone numbers.`);
    }
    const label = oneOf(PHONE_LABELS, row?.label, "mobile");
    const saved = reading ? savedPhone(row) : null;
    if (saved) {
      phones.push({ label, value: text, ...saved });
      continue;
    }
    const { display, tel, country } = formatPhone(text, given);
    phones.push({ label, value: display, ...(tel ? { tel } : {}), ...(country ? { country } : {}) });
  }

  const emails: ContactEmail[] = [];
  for (const row of emailRows) {
    const value = String(row?.value ?? "").trim();
    if (!value) continue;
    if (value.length > EMAIL_MAX || !EMAIL_PATTERN.test(value)) {
      if (reading) continue;
      return fail("Check the email address.");
    }
    if (emails.length >= entitlements.maxEmails) {
      if (reading) continue;
      return fail(`Use at most ${entitlements.maxEmails} email addresses.`);
    }
    emails.push({ label: oneOf(EMAIL_LABELS, row?.label, "work"), value });
  }

  let website = "";
  if (rawWebsite) {
    const normalized = normalizeLinkUrl(rawWebsite);
    if (normalized) website = normalized;
    else if (!reading) return fail("Check the website address.");
  }

  const seen = new Set<string>();
  const idFor = (value: unknown) => {
    let id = isItemId(value) && !seen.has(value) ? value : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    return id;
  };

  const links: ContactLink[] = [];
  for (const row of Array.isArray(input.links) ? input.links : []) {
    const label = clipGraphemes(cleanLabel(String(row?.label ?? "")), LABEL_MAX);
    const rawUrl = String(row?.url ?? "").trim();
    if (!label && !rawUrl) continue;
    if (!label || !rawUrl) {
      if (reading) continue;
      return fail("Add a label and a web address for each extra link.");
    }
    const url = normalizeLinkUrl(rawUrl);
    if (!url) {
      if (reading) continue;
      return fail(`“${label}” needs a normal web address.`);
    }
    if (links.length >= entitlements.maxContactLinks) {
      if (reading) continue;
      return fail(`Use at most ${entitlements.maxContactLinks} extra links.`);
    }
    links.push({
      id: idFor(row?.id),
      label,
      url,
      ...cleanCover(row?.imageId, row?.previewFor, url),
      ...cleanArea(row?.crop, row?.ratio),
    });
  }

  let socials: SocialProfile[];
  if (reading) {
    socials = parseSocials(input.socials, entitlements.maxSocials).filter((profile) => {
      if (seen.has(profile.id)) return false;
      seen.add(profile.id);
      return true;
    });
  } else {
    const result = sanitizeSocials(input.socials, entitlements.maxSocials, newId);
    if (result.state === "invalid") return result;
    socials = result.socials.map((profile) => ({ ...profile, id: idFor(profile.id) }));
  }

  const photoImageId = isImageId(input.photoImageId) ? input.photoImageId : null;
  const photoArea = cleanArea(input.photoCrop, input.photoRatio);
  const websiteArea = website ? cleanArea(input.websiteCrop, input.websiteRatio) : {};
  const websiteCover = website
    ? cleanCover(input.websiteImageId, input.websitePreviewFor, website)
    : { imageId: null, previewFor: null };

  if (!name) {
    const anything =
      org || pronouns || jobTitle || note || address || rawWebsite ||
      phones.length || emails.length || links.length || socials.length;
    return anything && !reading ? fail("Add a name to make the contact page.") : { state: "empty" };
  }
  return {
    state: "ready",
    title: name,
    data: {
      name,
      org,
      phone: phones[0]?.value ?? "",
      email: emails[0]?.value ?? "",
      website,
      websiteImageId: websiteCover.imageId,
      websitePreviewFor: websiteCover.previewFor,
      ...(websiteArea.crop ? { websiteCrop: websiteArea.crop, websiteRatio: websiteArea.ratio } : {}),
      pronouns,
      jobTitle,
      note,
      address,
      phones,
      emails,
      links,
      socials,
      photoImageId,
      ...(photoArea.crop ? { photoCrop: photoArea.crop, photoRatio: photoArea.ratio } : {}),
    },
  };
}

/** Every tappable item on a contact page that analytics names: extra links, then profiles. */
export function contactTargets(data: ContactData): PageTarget[] {
  return [
    ...data.links.map((link) => ({ id: link.id, label: link.label, url: link.url })),
    ...data.socials.map((profile) => ({
      id: profile.id,
      label: socialName(profile.platform),
      url: socialUrl(profile),
    })),
  ];
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

const EMPTY_LINKS: LinksData = { bio: "", items: [], links: [], socials: [], socialsAt: "top" };

/**
 * Stored JSON back into a page, re-validated so old or odd rows stay safe.
 * Reads both shapes: `{ v: 2, items, socials }` and the original `{ links }`.
 * Items stored without ids get ones from their position, the same every read.
 */
export function parseLinksData(value: unknown, entitlements?: Entitlements): LinksData {
  const raw = parseJson(value) as {
    bio?: unknown;
    items?: unknown;
    links?: unknown;
    socials?: unknown;
    socialsAt?: unknown;
  } | null;
  const result = sanitizeLinksPage(
    {
      title: "",
      bio: typeof raw?.bio === "string" ? raw.bio : "",
      items: Array.isArray(raw?.items) ? (raw.items as ItemDraft[]) : undefined,
      links: Array.isArray(raw?.links) ? (raw.links as LinkDraft[]) : undefined,
      socials: raw?.socials,
      socialsAt: raw?.socialsAt,
    },
    { entitlements, newId: sequentialIds(), mode: "read" },
  );
  return result.state === "ready" ? result.data : { ...EMPTY_LINKS };
}

/**
 * A Link Hub as stored. `links` is written beside `items` for one release,
 * so a previous version still serving during a deploy shows the links.
 */
export function serializeLinksData(data: LinksData): string {
  return JSON.stringify({
    v: 2,
    bio: data.bio,
    items: data.items,
    socials: data.socials,
    socialsAt: data.socialsAt,
    links: data.links,
  });
}

/**
 * Stored JSON back into a contact page, re-validated; reads both the original
 * single phone/email shape and the lists. Anything odd is left off.
 */
export function parseContactData(value: unknown, entitlements?: Entitlements): ContactData | null {
  const raw = parseJson(value) as ContactInput | null;
  const result = sanitizeContact(raw ?? {}, { entitlements, newId: sequentialIds(), mode: "read" });
  return result.state === "ready" ? result.data : null;
}

/** "Save contact": everything on the page a contacts app can keep. */
export function contactToVCard(
  contact: ContactData,
  photo?: { mime: "image/jpeg" | "image/png"; base64: string },
): VCardPayload {
  return {
    name: contact.name,
    org: contact.org,
    phone: contact.phone,
    email: contact.email,
    url: contact.website,
    title: contact.jobTitle,
    note: contact.note,
    address: contact.address,
    phones: contact.phones,
    emails: contact.emails,
    urls: contact.links.map((link) => link.url),
    socials: contact.socials.map((profile) => ({
      type: profile.platform,
      url: socialUrl(profile),
    })),
    photo,
  };
}

/** The layouts a page of this kind may use; anything else shows as a list. */
export function layoutFor(kind: CreationKind, value: unknown): PageLayout {
  if (!isPageLayout(value)) return "simple";
  return kind === "contact" && !CONTACT_LAYOUTS.includes(value) ? "simple" : value;
}
