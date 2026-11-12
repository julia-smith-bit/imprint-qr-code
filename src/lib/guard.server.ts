import { getRequest } from "@tanstack/react-start/server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import { getSql } from "@/lib/db";
import { hashedClientKey } from "@/lib/client-key.server";
import { allowRequestDb } from "@/lib/rate-limit";

const BLOCKED = "This request was blocked. Reload the page and try again.";

/**
 * For every server function that changes something. Fetch Metadata rejects
 * scripted cross-site requests (see isolation.server.ts); the Origin check
 * covers browsers that don't send `Sec-Fetch-Site`. SameSite=Lax cookies
 * already stay off cross-site POSTs; this is defense in depth.
 */
export function assertSameOrigin(): void {
  try {
    assertSameSiteRequest();
  } catch {
    throw new Error(BLOCKED);
  }
  const request = getRequest();
  const origin = request?.headers.get("origin");
  if (!request || !origin) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new Error(BLOCKED);
  }
  if (originHost !== new URL(request.url).host) throw new Error(BLOCKED);
}

function requesterKey(): string {
  try {
    return hashedClientKey(getRequest());
  } catch {
    return "local";
  }
}

/**
 * Database-backed limit per requester (or per `subject`, e.g. a library id).
 * Throws `message` once the window is used up.
 */
export async function enforceLimit(
  name: string,
  limit: { max: number; windowMs: number },
  message: string,
  subject = requesterKey(),
): Promise<void> {
  const sql = await getSql();
  if (!(await allowRequestDb(sql, `${name}:${subject}`, limit)).ok) {
    throw new Error(message);
  }
}
