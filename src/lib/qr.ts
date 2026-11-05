import { contrastRatio } from "./color.ts";

export const ERROR_LEVELS = [
  { value: "L", label: "L", hint: "7% recovery" },
  { value: "M", label: "M", hint: "15% recovery" },
  { value: "Q", label: "Q", hint: "25% recovery" },
  { value: "H", label: "H", hint: "30% recovery" },
] as const;

export type ErrorLevel = (typeof ERROR_LEVELS)[number]["value"];

export const PAYLOAD_KINDS = [
  { value: "links", label: "Link Hub" },
  { value: "vcard", label: "Contact" },
  { value: "text", label: "Text" },
] as const;

export type PayloadKind = (typeof PAYLOAD_KINDS)[number]["value"];

export type VCardPayload = {
  name: string;
  org: string;
  /** Used when `phones` / `emails` aren't given (a single number and address). */
  phone: string;
  email: string;
  url: string;
  title?: string;
  note?: string;
  /** Up to three lines. */
  address?: string;
  /** `tel`: the number in E.164, saved in place of the shown text when present. */
  phones?: readonly { label: string; value: string; tel?: string }[];
  emails?: readonly { label: string; value: string }[];
  /** Extra links, after the website. */
  urls?: readonly string[];
  socials?: readonly { type: string; url: string }[];
  photo?: { mime: "image/jpeg" | "image/png"; base64: string };
};

export type ExportFormat = "png" | "svg";

export const COLOR_PRESETS = [
  { name: "Ink", fg: "#1A1814", bg: "#FFFFFF" },
  { name: "Invert", fg: "#FFFFFF", bg: "#1A1814" },
  { name: "Navy", fg: "#1E3A5F", bg: "#F7F4EF" },
  { name: "Forest", fg: "#1F3D2B", bg: "#F4F7F2" },
] as const;

export const SIZE_MIN = 128;
export const SIZE_MAX = 1024;
export const SIZE_STEP = 8;
export const SIZE_DEFAULT = 320;
export const TEXT_MAX = 2000;
export const LOGO_FILE_MAX_BYTES = 1_000_000;
export const QR_MARGIN = 2;

const HEX6 = /^#?([0-9a-fA-F]{6})$/;
const HEX3 = /^#?([0-9a-fA-F]{3})$/;

export function normalizeHex(
  value: string,
  options: { short?: boolean } = {},
): string | null {
  const trimmed = value.trim();
  const six = HEX6.exec(trimmed);
  if (six?.[1]) return `#${six[1].toUpperCase()}`;
  if (options.short === false) return null;
  const three = HEX3.exec(trimmed);
  if (three?.[1]) {
    const [r, g, b] = three[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

export { contrastRatio };

export function isLowContrast(fg: string, bg: string): boolean {
  return contrastRatio(fg, bg) < 3;
}

function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function normalizeHref(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

const TEL_TYPES: Record<string, string> = { mobile: "CELL", work: "WORK", home: "HOME" };
const EMAIL_TYPES: Record<string, string> = {
  work: "INTERNET,WORK",
  home: "INTERNET,HOME",
  other: "INTERNET",
};
/** X-SOCIALPROFILE types are lowercase words (iOS reads them; others keep the URL). */
const SOCIAL_TYPE = /^[a-z]{1,20}$/;

/**
 * Lines longer than 75 bytes continue on the next line after a space
 * (RFC 2426 folding); multi-byte characters are never split.
 */
function foldLine(line: string): string {
  if (line.length <= 75 && /^[\x20-\x7e]*$/.test(line)) return line;
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = char.charCodeAt(0) < 0x80 ? 1 : encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
      limit = 74; // the leading space of a continuation line counts
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\n ");
}

/** `N` (required in vCard 3.0): family name last, the rest as given names. */
function structuredName(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const family = words.length > 1 ? words[words.length - 1]! : "";
  const given = words.length > 1 ? words.slice(0, -1).join(" ") : (words[0] ?? "");
  return `N:${escapeVCard(family)};${escapeVCard(given)};;;`;
}

export function encodeVCard(input: VCardPayload): string {
  const name = input.name.trim();
  if (!name) return "";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${escapeVCard(name)}`, structuredName(name)];
  const org = input.org.trim();
  if (org) lines.push(`ORG:${escapeVCard(org)}`);
  const title = input.title?.trim();
  if (title) lines.push(`TITLE:${escapeVCard(title)}`);

  const phones: readonly { label: string; value: string; tel?: string }[] =
    input.phones ?? (input.phone.trim() ? [{ label: "mobile", value: input.phone }] : []);
  for (const phone of phones) {
    // The full international number, so the saved contact dials from anywhere.
    const value = (phone.tel ?? phone.value).trim();
    if (value) lines.push(`TEL;TYPE=${TEL_TYPES[phone.label] ?? "VOICE"}:${escapeVCard(value)}`);
  }
  if (input.emails) {
    for (const email of input.emails) {
      const value = email.value.trim();
      if (value) lines.push(`EMAIL;TYPE=${EMAIL_TYPES[email.label] ?? "INTERNET"}:${escapeVCard(value)}`);
    }
  } else {
    const email = input.email.trim();
    if (email) lines.push(`EMAIL:${escapeVCard(email)}`);
  }

  const address = input.address?.trim();
  if (address) lines.push(`ADR;TYPE=WORK:;;${escapeVCard(address)};;;;`);
  const url = normalizeHref(input.url);
  if (url) lines.push(`URL:${escapeVCard(url)}`);
  for (const extra of input.urls ?? []) {
    const href = normalizeHref(extra);
    if (href) lines.push(`URL:${escapeVCard(href)}`);
  }
  for (const social of input.socials ?? []) {
    if (!SOCIAL_TYPE.test(social.type)) continue;
    lines.push(`X-SOCIALPROFILE;TYPE=${social.type}:${escapeVCard(social.url)}`);
  }
  const note = input.note?.trim();
  if (note) lines.push(`NOTE:${escapeVCard(note)}`);
  if (input.photo && /^[A-Za-z0-9+/]+=*$/.test(input.photo.base64)) {
    const type = input.photo.mime === "image/png" ? "PNG" : "JPEG";
    lines.push(`PHOTO;ENCODING=b;TYPE=${type}:${input.photo.base64}`);
  }
  lines.push("END:VCARD");
  return lines.map(foldLine).join("\n");
}

/** What the code encodes directly. Contact and Links encode their page URL. */
export function payloadText(kind: PayloadKind, text: string): string {
  if (kind === "vcard" || kind === "links") return "";
  return text.trim();
}

function slugPart(value: string): string {
  return value
    .slice(0, 32)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function asciiFilename(name: string, ext: ExportFormat): string {
  // eslint-disable-next-line no-control-regex -- control characters are stripped on purpose.
  const trimmed = name.replace(/[\r\n\u0000]+/g, "").trim();
  const withoutExt = trimmed.replace(/\.(png|svg)$/i, "");
  const cleaned = withoutExt
    .replace(/\.\.+/g, "")
    .replace(/[^\w.-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  const stem = (cleaned || "qr-code").slice(0, 60);
  return `${stem}.${ext}`;
}

export function filenameFromContent(
  text: string,
  ext: ExportFormat = "png",
): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("BEGIN:VCARD")) return `qr-contact.${ext}`;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.replace(/^www\./, "").replace(/\./g, "-");
    if (host) return `qr-${host}.${ext}`;
  } catch {
    // not a URL
  }
  const slug = slugPart(trimmed);
  return slug ? `qr-${slug}.${ext}` : `qr-code.${ext}`;
}

export function filenameFromKind(
  kind: PayloadKind,
  input: { text: string; name: string; title?: string },
  ext: ExportFormat,
): string {
  if (kind === "vcard") {
    const slug = slugPart(input.name);
    return slug ? `qr-contact-${slug}.${ext}` : `qr-contact.${ext}`;
  }
  if (kind === "links") {
    const slug = slugPart(input.title ?? "");
    return slug ? `qr-${slug}.${ext}` : `qr-links.${ext}`;
  }
  return filenameFromContent(input.text, ext);
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(",");
  const meta = comma >= 0 ? dataUrl.slice(0, comma) : "";
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
  const binary =
    meta.includes(";base64") || comma < 0
      ? atob(payload)
      : decodeURIComponent(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function dataUrlToPngBlob(dataUrl: string): Blob {
  const bytes = dataUrlToBytes(dataUrl);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "image/png" });
}

export type QrExportInput = {
  text: string;
  fg: string;
  bg: string;
  size: number;
  level: ErrorLevel;
  format: ExportFormat;
  filename: string;
};

function readString(raw: Record<string, unknown>, key: string): string {
  const value = raw[key];
  return typeof value === "string" ? value : String(value ?? "");
}

export function parseQrExportInput(
  raw: Record<string, unknown>,
):
  | { ok: true; value: QrExportInput }
  | { ok: false; error: string; status: number } {
  const text = readString(raw, "text").trim();
  if (!text) return { ok: false, error: "Content is required", status: 400 };
  if (text.length > TEXT_MAX) {
    return { ok: false, error: "Content is too long", status: 400 };
  }

  const format = readString(raw, "format").toLowerCase() || "png";
  if (format !== "png" && format !== "svg") {
    return { ok: false, error: "Format must be png or svg", status: 400 };
  }

  const fg = normalizeHex(readString(raw, "fg")) ?? "#1A1814";
  const bg = normalizeHex(readString(raw, "bg")) ?? "#FFFFFF";

  const sizeRaw = Number(raw.size ?? SIZE_DEFAULT);
  const size = Number.isFinite(sizeRaw)
    ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, Math.round(sizeRaw)))
    : SIZE_DEFAULT;

  const levelParam = readString(raw, "level") || "M";
  const level = (
    ERROR_LEVELS.some((item) => item.value === levelParam) ? levelParam : "M"
  ) as ErrorLevel;

  const requested = readString(raw, "filename");
  const filename = asciiFilename(
    requested || filenameFromContent(text, format),
    format,
  );

  return {
    ok: true,
    value: { text, fg, bg, size, level, format, filename },
  };
}
