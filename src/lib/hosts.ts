/**
 * Which host serves what (plans/master-plan.md §5): public pages on the main
 * domain, the studio on `studio.`, a few paths on both. Pure, so tests run it
 * directly. Any host that's neither (localhost, *.workers.dev) serves everything.
 */

export type HostConfig = { publicHost: string | null; studioHost: string | null };

export type HostDecision =
  | { kind: "pass"; noindex: boolean }
  | { kind: "redirect"; status: 301 | 302; location: string };

/** Public pages. On `studio.` they move to the main domain. */
const PUBLIC_PATHS = ["/l/", "/c/", "/h/", "/@", "/api/vcard/", "/api/e"];

/**
 * Served on both hosts and never redirected: the studio loads images by relative
 * path and draws them on a canvas, so they have to stay same-origin. Also the
 * code, styles and server calls both kinds of page need.
 */
const SHARED_PATHS = [
  "/i/",
  "/api/qr",
  "/_serverFn/",
  "/_app/",
  "/emoji/",
  "/flags/",
  "/favicon.svg",
  "/manifest.webmanifest",
  "/cdn-cgi/",
];

/** Studio pages someone might open on the main domain by hand. */
const STUDIO_PATHS = ["/library", "/recover", "/admin", "/api/stats/"];

function matches(path: string, prefixes: string[]): boolean {
  return prefixes.some((prefix) => {
    if (prefix.endsWith("/") || prefix === "/@") return path.startsWith(prefix);
    return path === prefix || path.startsWith(`${prefix}/`);
  });
}

function hostOf(url: string | undefined): string | null {
  try {
    return url ? new URL(url).host : null;
  } catch {
    return null;
  }
}

export function hostConfig(publicUrl: string | undefined, studioUrl: string | undefined): HostConfig {
  return { publicHost: hostOf(publicUrl), studioHost: hostOf(studioUrl) };
}

export function routeHost(request: {
  host: string;
  path: string;
  search: string;
  method: string;
  config: HostConfig;
}): HostDecision {
  const { host, path, search, method, config } = request;
  const { publicHost, studioHost } = config;
  const onStudio = host === studioHost;
  const pass: HostDecision = { kind: "pass", noindex: onStudio };

  // Browsers turn a redirected POST into a GET and Stripe doesn't follow
  // redirects at all, so a POST on the wrong host fails normally instead.
  if (method !== "GET" && method !== "HEAD") return pass;
  if (!publicHost || !studioHost) return pass;

  if (host === `www.${publicHost}`) {
    return { kind: "redirect", status: 301, location: `https://${publicHost}${path}${search}` };
  }
  if (onStudio) {
    return matches(path, PUBLIC_PATHS)
      ? { kind: "redirect", status: 301, location: `https://${publicHost}${path}${search}` }
      : pass;
  }
  if (host !== publicHost) return pass;

  if (matches(path, PUBLIC_PATHS) || matches(path, SHARED_PATHS)) return pass;
  if (matches(path, STUDIO_PATHS)) {
    return { kind: "redirect", status: 301, location: `https://${studioHost}${path}${search}` };
  }
  // Everything else belongs to the landing page once it has the domain. Only
  // temporary, so browsers don't remember this and skip the landing page later.
  return {
    kind: "redirect",
    status: 302,
    location: `https://${studioHost}/${path === "/" ? search : ""}`,
  };
}

/**
 * Paths search engines must never index, on any host: contact pages and their
 * vCards hold phone numbers and emails (plans/master-plan.md ground rule 12).
 */
export function neverIndexed(path: string): boolean {
  return path.startsWith("/c/") || path.startsWith("/api/vcard/");
}

/**
 * Paths never cached anywhere: /@name and /h/<code> show whoever owns the name
 * or code right now. After a transfer, a suspension or a deletion, a cached
 * copy would keep serving the previous owner's page (plans/usernames.md §4).
 */
export function neverCached(path: string): boolean {
  return path.startsWith("/@") || path.startsWith("/h/");
}

/**
 * The address QR codes and shared links should carry, from where the studio is
 * open: `studio.identicuz.com` shares `identicuz.com`. Anywhere else (localhost,
 * *.workers.dev) is a single host and shares itself.
 */
export function publicOriginFrom(origin: string): string {
  return origin.replace(/^(https?:\/\/)studio\./, "$1");
}
