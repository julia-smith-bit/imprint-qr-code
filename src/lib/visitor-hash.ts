import { createHash, createHmac } from "node:crypto";
import { utcDay } from "./analytics.ts";

/**
 * A visitor id that only lives for one UTC day. The day key is derived from
 * the server secret and never stored, so once the day is over nobody (Identicuz
 * included) can recompute it or link a visitor's days together. The page id
 * is mixed in so the same person gets unrelated ids on different pages.
 */
export function visitorHash(
  secret: string,
  now: number,
  creationId: string,
  ip: string,
  userAgent: string,
): string {
  const dayKey = createHmac("sha256", secret)
    .update(`analytics:${utcDay(now)}`)
    .digest("hex");
  return createHash("sha256")
    .update(`${dayKey}|${creationId}|${ip}|${userAgent}`)
    .digest("hex")
    .slice(0, 16);
}
