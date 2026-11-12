/**
 * Usernames are public, human-facing handles for a passcode library (the
 * account). They are never a credential — the passcode alone unlocks — and
 * payments key on the internal library id, never on the username.
 *
 * ASCII only, so look-alike letters from other scripts can't impersonate an
 * existing name. Hyphens and underscores are only decoration: `usernameKey`
 * drops them, and the key is unique, so "john-doe", "john_doe" and "johndoe"
 * are one name. Keep the shapes in sync with the `libraries_username_shape`
 * check in db/migrations/0015_username_format.sql.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
/** Letters and numbers, single separators between them, never at either end. */
const SEPARATED = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

/**
 * What the database stores is a little wider than what anyone may pick: two
 * characters and a leading digit are allowed, so a verified company can be
 * granted "@3m" or "@hp" by an admin (plans/protected-names.md).
 */
export const STORED_USERNAME_MIN = 2;

/**
 * Names nobody may take, because they read as the app, its staff or one of
 * its pages. Written as keys (separators dropped): "sign-in" is "signin".
 */
const RESERVED = new Set([
  // The app, its staff and its former names
  "about",
  "abuse",
  "account",
  "accounts",
  "admin",
  "administrator",
  "anonymous",
  "api",
  "app",
  "assistant",
  "careers",
  "contact",
  "gnarkly",
  "help",
  "identicus",
  "identicuz",
  "identikuz",
  "imprint",
  "info",
  "lyynki",
  "me",
  "moderator",
  "null",
  "official",
  "owner",
  "report",
  "root",
  "security",
  "staff",
  "staging",
  "status",
  "support",
  "system",
  "team",
  "undefined",
  "user",
  "username",
  "usernames",
  "verified",
  "www",
  // Signing in and the account
  "auth",
  "callback",
  "login",
  "logout",
  "mail",
  "oauth",
  "passcode",
  "password",
  "reset",
  "settings",
  "signin",
  "signup",
  "verify",
  "welcome",
  // Money (plans/master-plan.md phases 5, 6 and 8)
  "auction",
  "billing",
  "buy",
  "cancel",
  "checkout",
  "invoice",
  "invoices",
  "market",
  "marketplace",
  "payment",
  "payments",
  "plans",
  "portal",
  "pricing",
  "refund",
  "refunds",
  "sell",
  "subscribe",
  "transfer",
  "trial",
  // The studio's own words
  "analytics",
  "assets",
  "create",
  "dashboard",
  "download",
  "edit",
  "embed",
  "explore",
  "features",
  "home",
  "library",
  "links",
  "mcp",
  "new",
  "pages",
  "share",
  "start",
  "stats",
  "studio",
  // The website's pages (plans/landing.md §4), so nobody looks official there
  "aimascot",
  "blog",
  "custompages",
  "demo",
  "digitalbusinesscard",
  "docs",
  "faq",
  "for",
  "guides",
  "legal",
  "linkinbio",
  "playableads",
  "privacy",
  "qrcodeanalytics",
  "qrcodegenerator",
  "terms",
]);

/** Prefixes reserved too, so "identicuz_help" or "admin-julia" can't pose as staff. */
const RESERVED_PREFIXES = [
  "admin",
  "gnarkly",
  "identicus",
  "identicuz",
  "identikuz",
  "imprint",
  "lyynki",
  "moderator",
  "official",
  "support",
];

/**
 * A key and how it reads with look-alike characters swapped back: "0" for o,
 * "5" for s, "rn" for m, and "1" for either l or i. So "adm1n", "5upport" and
 * "rnoderator" are caught as reserved names.
 */
export function lookalikeKeys(key: string): string[] {
  const base = key.replace(/0/g, "o").replace(/5/g, "s").replace(/rn/g, "m");
  return [...new Set([key, base.replace(/1/g, "l"), base.replace(/1/g, "i")])];
}

function isReservedKey(key: string): boolean {
  return lookalikeKeys(key).some(
    (candidate) =>
      RESERVED.has(candidate) || RESERVED_PREFIXES.some((prefix) => candidate.startsWith(prefix)),
  );
}

/** Forgiving input: surrounding spaces, a leading "@", and any case. */
export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

/** The name with its separators dropped: what makes two usernames the same. */
export function usernameKey(normalized: string): string {
  return normalized.replace(/[-_]/g, "");
}

/**
 * Whether a normalized string could be a stored username, for lookups
 * (unlock, recovery). Reserved and protected names pass: they belong to
 * someone who must still be able to sign in.
 */
export function isStoredUsernameShape(normalized: string): boolean {
  return (
    normalized.length >= STORED_USERNAME_MIN &&
    normalized.length <= USERNAME_MAX &&
    SEPARATED.test(normalized)
  );
}

/** Why a normalized username can't be picked, or null when it can. */
export function usernameProblem(normalized: string): string | null {
  if (!normalized) return "Choose a username.";
  if (normalized.length < USERNAME_MIN) {
    return `Use at least ${USERNAME_MIN} characters.`;
  }
  if (normalized.length > USERNAME_MAX) {
    return `Use ${USERNAME_MAX} characters or fewer.`;
  }
  if (!/^[a-z]/.test(normalized)) return "Start with a letter.";
  if (!/^[a-z0-9_-]+$/.test(normalized)) {
    return "Use only letters, numbers, hyphens and underscores.";
  }
  if (!SEPARATED.test(normalized)) {
    return "Use one hyphen or underscore at a time, and don't end with one.";
  }
  if (isReservedKey(usernameKey(normalized))) {
    return "That username is reserved. Try another.";
  }
  return null;
}

export function isUsername(value: unknown): value is string {
  return typeof value === "string" && usernameProblem(value) === null;
}
