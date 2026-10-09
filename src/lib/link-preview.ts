/**
 * Pure helpers for automatic link covers: pick the preview image a page
 * advertises, and refuse addresses a server-side fetch must never reach.
 */

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x2F;|&#0*47;/gi, "/");
}

function readAttributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const re = /([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (const match of tag.matchAll(re)) {
    const name = match[1]!.toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? "";
    if (!attrs.has(name)) attrs.set(name, decodeEntities(value.trim()));
  }
  return attrs;
}

const META_PRIORITY = [
  "og:image:secure_url",
  "og:image:url",
  "og:image",
  "twitter:image",
  "twitter:image:src",
];

/** The best preview image URL in a page's <head>, absolute, http(s) only. */
export function extractPreviewImage(html: string, baseUrl: string): string | null {
  const found = new Map<string, string>();
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = readAttributes(match[0]);
    const key = (attrs.get("property") ?? attrs.get("name") ?? "").toLowerCase();
    const content = attrs.get("content");
    if (key && content && !found.has(key)) found.set(key, content);
  }
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = readAttributes(match[0]);
    const rel = (attrs.get("rel") ?? "").toLowerCase().split(/\s+/);
    const href = attrs.get("href");
    if (rel.includes("image_src") && href && !found.has("image_src")) {
      found.set("image_src", href);
    }
  }
  for (const key of [...META_PRIORITY, "image_src"]) {
    const raw = found.get(key);
    if (!raw) continue;
    try {
      const url = new URL(raw, baseUrl);
      if (url.protocol === "http:" || url.protocol === "https:") {
        return url.toString();
      }
    } catch {
      // try the next candidate
    }
  }
  return null;
}

function ipv4Parts(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  return nums.every((n) => n >= 0 && n <= 255) ? nums : null;
}

function isBlockedIpv4(ip: string): boolean {
  const p = ipv4Parts(ip);
  if (!p) return true;
  const [a, b] = p as [number, number, number, number];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
    (a === 169 && b === 254) || // link-local, cloud metadata
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && p[2] === 0) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224 // multicast and reserved
  );
}

/** True for any address a link-preview fetch must not connect to. */
export function isBlockedAddress(ip: string): boolean {
  const value = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (value.includes(".") && !value.includes(":")) return isBlockedIpv4(value);
  if (!value.includes(":")) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
  if (mapped?.[1]) return isBlockedIpv4(mapped[1]);
  if (value === "::" || value === "::1") return true;
  const first = Number.parseInt(value.split(":")[0] || "0", 16);
  if (Number.isNaN(first)) return true;
  return (
    (first & 0xfe00) === 0xfc00 || // unique local fc00::/7
    (first & 0xffc0) === 0xfe80 || // link-local fe80::/10
    (first & 0xff00) === 0xff00 || // multicast
    value.startsWith("64:ff9b:") || // NAT64 can reach IPv4 internals
    value.startsWith("2002:") || // 6to4 embeds IPv4
    value.startsWith("::") // other embedded/compat forms
  );
}
