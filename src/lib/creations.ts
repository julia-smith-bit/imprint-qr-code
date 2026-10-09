import { isImageId } from "./images.ts";
import type { VCardPayload } from "./qr.ts";

/**
 * Creations are the public pages a QR can open: a page of links (/l/<id>) or
 * a contact page (/c/<id>). Everything here is pure and shared by the studio,
 * the server functions and the public pages.
 */
export const LINK_MAX = 8;
export const LABEL_MAX = 40;
export const URL_MAX = 500;
export const TITLE_MAX = 48;
export const BIO_MAX = 240;
export const NAME_MAX = 80;
export const ORG_MAX = 80;
export const PHONE_MAX = 32;
export const EMAIL_MAX = 120;
export const CREATION_ID_LENGTH = 16;

/** Upload sizes: data-URL characters, enforced again on the server. */
export const LOGO_UPLOAD = { max: 512, maxChars: 260_000 } as const;
export const COVER_UPLOAD = { max: 640, maxChars: 320_000 } as const;

export type CreationKind = "links" | "contact";
export type PageLayout = "simple" | "visual";
export const PAGE_LAYOUTS: PageLayout[] = ["simple", "visual"];

/**
 * `auto`: Imprint fetches the link's preview image (`previewFor` records which
 * URL it was fetched for). `upload`: the creator's own cover. `none`: no image.
 */
export type ImageSource = "auto" | "upload" | "none";

export type LinkItem = {
  label: string;
  url: string;
  imageId: string | null;
  imageSource: ImageSource;
  previewFor: string | null;
};

export type LinksData = { bio: string; links: LinkItem[] };

export type ContactData = {
  name: string;
  org: string;
  phone: string;
  email: string;
  website: string;
};

export type LinkDraft = {
  label: string;
  url: string;
  imageId?: string | null;
  imageSource?: ImageSource;
  previewFor?: string | null;
};

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const CREATION_ID = /^[a-z0-9]{16}$/;

export function isCreationId(value: unknown): value is string {
  return typeof value === "string" && CREATION_ID.test(value);
}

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

export function normalizeLinkUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > URL_MAX) return null;
  if (/[\s\u0000]/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname;
  if (!host) return null;
  const local = host === "localhost" || host.endsWith(".localhost");
  if (!local && !host.includes(".")) return null;
  if (url.toString().length > URL_MAX) return null;
  return url.toString();
}

export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function cleanLabel(value: string): string {
  return value.replace(/[\r\n\u0000]/g, " ").replace(/\s+/g, " ").trim();
}

/** Plain-text bio: keeps line breaks (at most one blank line), drops controls. */
export function cleanBio(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, BIO_MAX)
    .trim();
}

function cleanImageSource(value: unknown): ImageSource {
  return value === "upload" || value === "none" ? value : "auto";
}

function cleanLink(row: LinkDraft, url: string, label: string): LinkItem {
  const source = cleanImageSource(row.imageSource);
  const imageId = source !== "none" && isImageId(row.imageId) ? row.imageId : null;
  const previewFor =
    source === "auto" && typeof row.previewFor === "string" ? row.previewFor : null;
  return { label, url, imageId, imageSource: source, previewFor };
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

export function sanitizeLinksPage(input: {
  title: string;
  bio?: string;
  links: LinkDraft[];
}): LinksSanitize {
  const title = cleanLabel(String(input.title ?? "")).slice(0, TITLE_MAX);
  const bio = cleanBio(String(input.bio ?? ""));
  const links: LinkItem[] = [];
  const sources: number[] = [];
  let unfinished = false;

  for (const [index, row] of (Array.isArray(input.links) ? input.links : []).entries()) {
    const label = cleanLabel(String(row?.label ?? "")).slice(0, LABEL_MAX);
    const rawUrl = String(row?.url ?? "").trim();
    if (!label && !rawUrl) continue;
    if (!label || !rawUrl) {
      unfinished = true;
      continue;
    }
    const url = normalizeLinkUrl(rawUrl);
    if (!url) {
      return { state: "invalid", error: `“${label}” needs a normal web address.` };
    }
    links.push(cleanLink(row, url, label));
    sources.push(index);
    if (links.length > LINK_MAX) {
      return { state: "invalid", error: `Use at most ${LINK_MAX} links.` };
    }
  }

  if (links.length === 0) {
    return unfinished
      ? { state: "invalid", error: "Add a label and a web address for each link." }
      : { state: "empty" };
  }
  return { state: "ready", title, data: { bio, links }, sources, unfinished };
}

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const PHONE = /^[0-9+()./\-\s]{3,}$/;

export type ContactSanitize =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  | { state: "ready"; title: string; data: ContactData };

export function sanitizeContact(input: Partial<ContactData>): ContactSanitize {
  const name = cleanLabel(String(input.name ?? "")).slice(0, NAME_MAX);
  const org = cleanLabel(String(input.org ?? "")).slice(0, ORG_MAX);
  const phone = cleanLabel(String(input.phone ?? ""));
  const email = String(input.email ?? "").trim();
  const rawWebsite = String(input.website ?? "").trim();

  if (!name) {
    return name || org || phone || email || rawWebsite
      ? { state: "invalid", error: "Add a name to make the contact page." }
      : { state: "empty" };
  }
  if (phone && (phone.length > PHONE_MAX || !PHONE.test(phone))) {
    return { state: "invalid", error: "Use digits, spaces, and + ( ) - for the phone." };
  }
  if (email && (email.length > EMAIL_MAX || !EMAIL.test(email))) {
    return { state: "invalid", error: "Check the email address." };
  }
  let website = "";
  if (rawWebsite) {
    const normalized = normalizeLinkUrl(rawWebsite);
    if (!normalized) return { state: "invalid", error: "Check the website address." };
    website = normalized;
  }
  return { state: "ready", title: name, data: { name, org, phone, email, website } };
}

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/** Stored JSON back into a page, re-validated so old/odd rows stay safe. */
export function parseLinksData(value: unknown): LinksData {
  const raw = parseJson(value) as { bio?: unknown; links?: unknown } | null;
  const result = sanitizeLinksPage({
    title: "",
    bio: typeof raw?.bio === "string" ? raw.bio : "",
    links: Array.isArray(raw?.links) ? (raw.links as LinkDraft[]) : [],
  });
  return result.state === "ready" ? result.data : { bio: "", links: [] };
}

export function parseContactData(value: unknown): ContactData | null {
  const raw = parseJson(value) as Partial<ContactData> | null;
  const result = sanitizeContact(raw ?? {});
  return result.state === "ready" ? result.data : null;
}

export function contactToVCard(contact: ContactData): VCardPayload {
  return {
    name: contact.name,
    org: contact.org,
    phone: contact.phone,
    email: contact.email,
    url: contact.website,
  };
}

export function isPageLayout(value: unknown): value is PageLayout {
  return value === "simple" || value === "visual";
}
