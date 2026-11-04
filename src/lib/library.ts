/**
 * Passcodes unlock a creator's library ("My creations") without accounts.
 * Identicuz generates them: 16 Crockford base32 characters = 80 random bits,
 * shown as XXXX-XXXX-XXXX-XXXX. That entropy makes a fast hash a safe lookup
 * key: guessing one code is infeasible, so no slow hash is needed.
 *
 * The stored hash is an HMAC under a server-only pepper (`passcodeHmac`).
 * Without it, a leaked database would let one guess be tested against every
 * library at once. `passcodeHash` is the older, unpeppered SHA-256, still
 * read so libraries made before the pepper can unlock (and get upgraded).
 *
 * Recovery keys use the same alphabet: 25 characters = 125 bits, shown as
 * five groups of five so they can't be mistaken for a passcode.
 */

// Crockford base32: no I, L, O, U, so codes are easy to read back and type.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const PASSCODE_LENGTH = 16;
const SHAPE = new RegExp(`^[${ALPHABET}]{${PASSCODE_LENGTH}}$`);
export const RECOVERY_KEY_LENGTH = 25;
const RECOVERY_SHAPE = new RegExp(`^[${ALPHABET}]{${RECOVERY_KEY_LENGTH}}$`);

export const SESSION_DAYS = 7;
export const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

function randomCode(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  // 256 % 32 === 0, so masking keeps every character equally likely.
  for (const byte of bytes) out += ALPHABET[byte & 31];
  return out;
}

export function generatePasscode(): string {
  return formatPasscode(randomCode(PASSCODE_LENGTH));
}

export function generateRecoveryKey(): string {
  return formatRecoveryKey(randomCode(RECOVERY_KEY_LENGTH));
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

/** Recovery keys forgive the same typing slips as passcodes. */
export const normalizeRecoveryKey = normalizePasscode;

export function isRecoveryKeyShape(normalized: string): boolean {
  return RECOVERY_SHAPE.test(normalized);
}

export function formatRecoveryKey(normalized: string): string {
  return normalized.match(/.{1,5}/g)?.join("-") ?? normalized;
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The pre-pepper hash. Read only, to find and upgrade older libraries. */
export async function passcodeHash(normalized: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`imprint-passcode:${normalized}`),
  );
  return hex(digest);
}

/**
 * HMAC-SHA256 of `label:value` under the pepper. The label keeps a passcode,
 * a recovery key and an email that happen to share characters from ever
 * hashing alike.
 */
export async function pepperedHash(label: string, value: string, pepper: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(`${label}:${value}`)));
}

export function passcodeHmac(normalized: string, pepper: string): Promise<string> {
  return pepperedHash("imprint-passcode", normalized, pepper);
}

export function recoveryKeyHmac(normalized: string, pepper: string): Promise<string> {
  return pepperedHash("imprint-recovery", normalized, pepper);
}
