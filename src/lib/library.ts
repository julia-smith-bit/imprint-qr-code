/**
 * Passcodes unlock a creator's library ("My creations") without accounts.
 * Imprint generates them: 16 Crockford base32 characters = 80 random bits,
 * shown as XXXX-XXXX-XXXX-XXXX. That entropy makes a plain SHA-256 a safe
 * lookup key — guessing is infeasible, so no slow hash or pepper is needed.
 */

// Crockford base32: no I, L, O, U, so codes are easy to read back and type.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const PASSCODE_LENGTH = 16;
const SHAPE = new RegExp(`^[${ALPHABET}]{${PASSCODE_LENGTH}}$`);

export const SESSION_DAYS = 7;
export const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

export function generatePasscode(): string {
  const bytes = new Uint8Array(PASSCODE_LENGTH);
  crypto.getRandomValues(bytes);
  let out = "";
  // 256 % 32 === 0, so masking keeps every character equally likely.
  for (const byte of bytes) out += ALPHABET[byte & 31];
  return formatPasscode(out);
}

/** Forgiving input: any case, spaces or dashes, and look-alike letters. */
export function normalizePasscode(value: string): string {
  return value
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

export function isPasscodeShape(normalized: string): boolean {
  return SHAPE.test(normalized);
}

export function formatPasscode(normalized: string): string {
  return normalized.match(/.{1,4}/g)?.join("-") ?? normalized;
}

export async function passcodeHash(normalized: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`imprint-passcode:${normalized}`),
  );
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
