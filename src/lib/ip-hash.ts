import { createHmac } from "node:crypto";

/**
 * A keyed hash of an IP, for rate-limit keys stored in the database
 * (plans/master-plan.md phase 1). Keyed with the pepper under its own label,
 * so a leaked `rate_limits` table can't be reversed by hashing every IPv4
 * address. The label is an internal identifier: changing it only resets the
 * limits. "local" (no IP, as in dev) stays readable.
 */
export function hashIp(ip: string, pepper: string): string {
  if (ip === "local") return ip;
  return createHmac("sha256", pepper).update(`imprint-ip:${ip}`).digest("base64url").slice(0, 22);
}
