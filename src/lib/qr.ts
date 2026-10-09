export const ERROR_LEVELS = [
  { value: "L", label: "L", hint: "7% recovery" },
  { value: "M", label: "M", hint: "15% recovery" },
  { value: "Q", label: "Q", hint: "25% recovery" },
  { value: "H", label: "H", hint: "30% recovery" },
] as const;

export type ErrorLevel = (typeof ERROR_LEVELS)[number]["value"];

export const PAYLOAD_KINDS = [
  { value: "text", label: "Text" },
  { value: "wifi", label: "Wi-Fi" },
  { value: "vcard", label: "Contact" },
  { value: "links", label: "Links" },
] as const;

export type PayloadKind = (typeof PAYLOAD_KINDS)[number]["value"];

export const WIFI_SECURITIES = [
  { value: "WPA", label: "WPA/WPA2" },
  { value: "WEP", label: "WEP" },
  { value: "nopass", label: "Open" },
] as const;

export type WifiSecurity = (typeof WIFI_SECURITIES)[number]["value"];

export type WifiPayload = {
  ssid: string;
  password: string;
  security: WifiSecurity;
  hidden: boolean;
};

export type VCardPayload = {
  name: string;
  org: string;
  phone: string;
  email: string;
  url: string;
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

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const raw = hex.replace("#", "");
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  return (
    0.2126 * channelToLinear(r) +
    0.7152 * channelToLinear(g) +
    0.0722 * channelToLinear(b)
  );
}

export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function isLowContrast(fg: string, bg: string): boolean {
  return contrastRatio(fg, bg) < 3;
}

function escapeWifi(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function encodeWifi(input: WifiPayload): string {
  const ssid = input.ssid.trim();
  if (!ssid) return "";
  const parts = [`WIFI:T:${input.security}`, `S:${escapeWifi(ssid)}`];
  if (input.security !== "nopass") {
    parts.push(`P:${escapeWifi(input.password)}`);
  }
  parts.push(`H:${input.hidden ? "true" : "false"}`);
  return `${parts.join(";")};;`;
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

export function encodeVCard(input: VCardPayload): string {
  const name = input.name.trim();
  if (!name) return "";
  const lines = ["BEGIN:VCARD", "VERSION:3.0", `FN:${escapeVCard(name)}`];
  const org = input.org.trim();
  if (org) lines.push(`ORG:${escapeVCard(org)}`);
  const phone = input.phone.trim();
  if (phone) lines.push(`TEL;TYPE=CELL:${escapeVCard(phone)}`);
  const email = input.email.trim();
  if (email) lines.push(`EMAIL:${escapeVCard(email)}`);
  const url = normalizeHref(input.url);
  if (url) lines.push(`URL:${escapeVCard(url)}`);
  lines.push("END:VCARD");
  return lines.join("\n");
}

/** What the code encodes directly. Contact and Links encode their page URL. */
export function payloadText(
  kind: PayloadKind,
  text: string,
  wifi: WifiPayload,
): string {
  if (kind === "wifi") return encodeWifi(wifi);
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
  if (trimmed.startsWith("WIFI:")) return `qr-wifi.${ext}`;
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
  input: { text: string; ssid: string; name: string; title?: string },
  ext: ExportFormat,
): string {
  if (kind === "wifi") {
    const slug = slugPart(input.ssid);
    return slug ? `qr-wifi-${slug}.${ext}` : `qr-wifi.${ext}`;
  }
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
