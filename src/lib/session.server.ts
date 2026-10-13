import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { getSql } from "@/lib/db";
import { isProduction, readEnv } from "@/lib/env.server";
import { SESSION_MS } from "@/lib/library";
import { createSessionToken, verifySessionToken } from "@/lib/session-token";

/**
 * `__Host-` (production): the browser only accepts it when Secure, Path=/ and
 * Domain-less, so no other site or subdomain can plant or overwrite it.
 * Plain http dev servers can't set Secure cookies, so dev uses a plain name.
 */
function cookieName(): string {
  return isProduction() ? "__Host-imprint_session" : "imprint_session";
}
/** The pre-username cookie; its tokens no longer verify, so just clear it. */
const LEGACY_COOKIE = "imprint_lib";
const DEV_SECRET = "imprint-local-dev-only-secret-do-not-use-in-production";

let warned = false;

function secret(): string {
  const value = readEnv("IMPRINT_SESSION_SECRET");
  if (value && value.length >= 32) return value;
  if (isProduction()) {
    throw new Error("Creations are unavailable right now. Try again later.");
  }
  if (!warned) {
    warned = true;
    console.warn(
      "[session] IMPRINT_SESSION_SECRET is not set — using a dev-only secret.",
    );
  }
  return DEV_SECRET;
}

export type Session = {
  libraryId: string;
  /** Null for libraries made before usernames, until the owner claims one. */
  username: string | null;
  expiresAt: number;
};

/**
 * The signed-in library, or null. The cookie's signature proves who issued it;
 * the database proves it is still current (deleted library, "Lock on all
 * devices" and passcode replacement all invalidate it).
 */
export async function getSession(): Promise<Session | null> {
  const claims = verifySessionToken(getCookie(cookieName()), secret());
  if (!claims) return null;
  const sql = await getSql();
  const rows = await sql<{ username: string | null; session_version: number }>`
    select username, session_version from libraries where id = ${claims.libraryId}
  `;
  const row = rows[0];
  if (!row || Number(row.session_version) !== claims.sessionVersion) return null;
  return { libraryId: claims.libraryId, username: row.username, expiresAt: claims.expiresAt };
}

export function startSession(libraryId: string, sessionVersion: number): number {
  const expiresAt = Date.now() + SESSION_MS;
  setCookie(
    cookieName(),
    createSessionToken({ libraryId, sessionVersion, expiresAt }, secret()),
    {
      httpOnly: true,
      secure: isProduction(),
      sameSite: "lax",
      path: "/",
      maxAge: Math.floor(SESSION_MS / 1000),
    },
  );
  if (getCookie(LEGACY_COOKIE)) deleteCookie(LEGACY_COOKIE, { path: "/" });
  return expiresAt;
}

export function endSession() {
  deleteCookie(cookieName(), { path: "/", secure: isProduction() });
  if (getCookie(LEGACY_COOKIE)) deleteCookie(LEGACY_COOKIE, { path: "/" });
}
