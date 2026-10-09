import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless library session: `<libraryId>.<expiresAtMs>.<hmac>`. The HMAC
 * covers id and expiry, so neither can be edited; expiry is fixed at unlock
 * (no sliding), after which the passcode has to be entered again.
 */
const ID = /^[a-z0-9]{16}$/;

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(
  libraryId: string,
  expiresAt: number,
  secret: string,
): string {
  const payload = `${libraryId}.${expiresAt}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): { libraryId: string; expiresAt: number } | null {
  if (!token || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [libraryId, expiresRaw, mac] = parts as [string, string, string];
  if (!ID.test(libraryId) || !/^\d{10,16}$/.test(expiresRaw)) return null;
  const expected = Buffer.from(sign(`${libraryId}.${expiresRaw}`, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { libraryId, expiresAt };
}
