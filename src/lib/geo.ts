/**
 * Countries Identicuz doesn't serve, and how a request's country is read.
 * The one list: the Cloudflare WAF rule (plans/infrastructure.md §7.2), the
 * server guard (geo.server.ts) and the contact-page phone countries all
 * follow it. Pure, so tests run it directly.
 */

/** ISO 3166-1 alpha-2 codes. Not offered, not accepted, not signed up. */
export const UNSERVED_COUNTRIES: ReadonlySet<string> = new Set(["RU"]);

/** Shown when a request from an unserved country tries to sign up or in. */
export const UNSERVED_MESSAGE = "Identicuz isn't available in your region.";

/** True for a country code (any case, any padding) the app doesn't serve. */
export function isUnservedCountry(code: unknown): boolean {
  return typeof code === "string" && UNSERVED_COUNTRIES.has(code.trim().toUpperCase());
}

/**
 * The visitor's country as Cloudflare sees it: the `CF-IPCountry` header,
 * else `request.cf.country` on Workers. Null when neither is there (local
 * dev, tests) or when Cloudflare couldn't tell ("XX") or it's Tor ("T1").
 */
export function requestCountry(request: Request | null | undefined): string | null {
  if (!request) return null;
  const cf = (request as Request & { cf?: { country?: unknown } }).cf;
  const raw = request.headers.get("cf-ipcountry") ?? (typeof cf?.country === "string" ? cf.country : "");
  const code = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : null;
}

/** True when the request comes from a country the app doesn't serve. */
export function isUnservedRequest(request: Request | null | undefined): boolean {
  return isUnservedCountry(requestCountry(request));
}
