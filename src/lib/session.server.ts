import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { isProduction, readEnv } from "@/lib/env.server";
import { SESSION_MS } from "@/lib/library";
import { createSessionToken, verifySessionToken } from "@/lib/session-token";

const COOKIE = "imprint_lib";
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

export function getSession(): { libraryId: string; expiresAt: number } | null {
  return verifySessionToken(getCookie(COOKIE), secret());
}

export function startSession(libraryId: string): number {
  const expiresAt = Date.now() + SESSION_MS;
  setCookie(COOKIE, createSessionToken(libraryId, expiresAt, secret()), {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
    maxAge: Math.floor(SESSION_MS / 1000),
  });
  return expiresAt;
}

export function endSession() {
  deleteCookie(COOKIE, { path: "/" });
}
