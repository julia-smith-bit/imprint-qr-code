import { readEnv } from "@/lib/env.server";

/**
 * Admins are listed by library id in IMPRINT_ADMIN_IDS (comma separated), a
 * server-only setting, never a database column: a leaked or injected
 * database can't make anyone an admin (plans/payments.md §7).
 */
export function isAdmin(libraryId: string): boolean {
  const ids = (readEnv("IMPRINT_ADMIN_IDS") ?? "").split(",").map((id) => id.trim());
  return ids.includes(libraryId);
}
