/**
 * Usernames are public, human-facing handles for a passcode library (the
 * account). They are never a credential — the passcode alone unlocks — and
 * payments key on the internal library id, never on the username.
 *
 * ASCII only, so look-alike letters from other scripts can't impersonate an
 * existing name. Keep the shape in sync with the `libraries_username_shape`
 * check in netlify/database/migrations/0005_accounts.sql.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
const SHAPE = /^[a-z][a-z0-9_]{2,19}$/;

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
  "imprint",
  "info",
  "library",
  "login",
  "logout",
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
]);

/** Prefixes reserved too, so "imprint_help" or "admin_julia" can't pose as staff. */
const RESERVED_PREFIXES = ["admin", "imprint", "moderator", "official", "support"];

/** Forgiving input: surrounding spaces, a leading "@", and any case. */
export function normalizeUsername(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

/** Why a normalized username can't be used, or null when it can. */
export function usernameProblem(normalized: string): string | null {
  if (!normalized) return "Choose a username.";
  if (normalized.length < USERNAME_MIN) {
    return `Use at least ${USERNAME_MIN} characters.`;
  }
  if (normalized.length > USERNAME_MAX) {
    return `Use ${USERNAME_MAX} characters or fewer.`;
  }
  if (!/^[a-z]/.test(normalized)) return "Start with a letter.";
  if (!SHAPE.test(normalized)) {
    return "Use only letters, numbers and underscores.";
  }
  if (
    RESERVED.has(normalized) ||
    RESERVED_PREFIXES.some((prefix) => normalized.startsWith(prefix))
  ) {
    return "That username is reserved. Try another.";
  }
  return null;
}

export function isUsername(value: unknown): value is string {
  return typeof value === "string" && usernameProblem(value) === null;
}
