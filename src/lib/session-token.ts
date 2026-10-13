import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Library session: `<libraryId>.<sessionVersion>.<expiresAtMs>.<hmac>`. The
 * HMAC covers all three, so none can be edited. Expiry is fixed at unlock (no
 * sliding). The version must still match the library's `session_version`
 * (checked against the database in session.server.ts), so bumping it signs
 * out every device at once.
 */
const ID = /^[a-z0-9]{16}$/;

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export type SessionClaims = {
  libraryId: string;
  sessionVersion: number;
  expiresAt: number;
};

export function createSessionToken(claims: SessionClaims, secret: string): string {
  const payload = `${claims.libraryId}.${claims.sessionVersion}.${claims.expiresAt}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  now = Date.now(),
): SessionClaims | null {
  if (!token || token.length > 200) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [libraryId, versionRaw, expiresRaw, mac] = parts as [string, string, string, string];
  if (
    !ID.test(libraryId) ||
    !/^[1-9]\d{0,8}$/.test(versionRaw) ||
    !/^\d{10,16}$/.test(expiresRaw)
  ) {
    return null;
  }
  const expected = Buffer.from(sign(`${libraryId}.${versionRaw}.${expiresRaw}`, secret));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }
  const expiresAt = Number(expiresRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { libraryId, sessionVersion: Number(versionRaw), expiresAt };
}
