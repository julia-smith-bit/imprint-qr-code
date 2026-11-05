/**
 * The address checks every page feature shares (links, contact details,
 * social profiles). Pure, no imports, so any module can use them.
 */
export const URL_MAX = 500;

export const EMAIL_PATTERN = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;

/** A web address as a page may link to it (http/https only), or null. */
export function normalizeLinkUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > URL_MAX) return null;
  // eslint-disable-next-line no-control-regex -- NUL is refused on purpose.
  if (/[\s\u0000]/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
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
