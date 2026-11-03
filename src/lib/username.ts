/**
 * Usernames are public, human-facing handles for a passcode library (the
 * account). They are never a credential — the passcode alone unlocks — and
 * payments key on the internal library id, never on the username.
 *
 * ASCII only, so look-alike letters from other scripts can't impersonate an
 * existing name. Hyphens and underscores are only decoration: `usernameKey`
 * drops them, and the key is unique, so "john-doe", "john_doe" and "johndoe"
 * are one name. Keep the shapes in sync with the `libraries_username_shape`
 * check in netlify/database/migrations/0015_username_format.sql.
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

/** Names nobody may take, because they read as the app or its staff. */
const RESERVED = new Set([
  "about",
  "account",
  "accounts",
  "admin",
  "administrator",
  "anonymous",
  "api",
  "app",
  "billing",
  "checkout",
  "contact",
  "help",
  "identicuz",
  "imprint",
  "info",
  "library",
  "login",
  "logout",
  "lyynki",
  "me",
  "moderator",
  "null",
  "official",
  "owner",
  "passcode",
  "password",
  "payment",
  "payments",
  "root",
  "security",
  "settings",
  "signin",
  "signup",
  "staff",
  "studio",
  "support",
  "system",
  "team",
  "undefined",
  "user",
  "username",
  "verified",
]);

/** Prefixes reserved too, so "identicuz_help" or "admin-julia" can't pose as staff. */
const RESERVED_PREFIXES = [
  "admin",
  "identicuz",
  "imprint",
  "lyynki",
  "moderator",
  "official",
  "support",
];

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
  const key = usernameKey(normalized);
  if (RESERVED.has(key) || RESERVED_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    return "That username is reserved. Try another.";
  }
  return null;
}

export function isUsername(value: unknown): value is string {
  return typeof value === "string" && usernameProblem(value) === null;
}
