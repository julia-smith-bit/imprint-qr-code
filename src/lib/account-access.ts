/**
 * Account states (plans/master-plan.md §4). The `library_access` view in
 * migration 0019 decides the state; this module only reads its answer, so
 * nothing in TypeScript computes "is this live" on its own.
 *
 * Version 1 of the view knows `active`, `suspended` and `deleting`. The billing
 * states are listed now so every caller already handles them.
 */
import type { SqlTag } from "./account-security.ts";

export type AccountState = "active" | "grace" | "unpaid" | "lapsed" | "suspended" | "deleting";

export type Access = { state: AccountState; live: boolean };

const STATES = new Set<string>(["active", "grace", "unpaid", "lapsed", "suspended", "deleting"]);

export function isAccountState(value: unknown): value is AccountState {
  return typeof value === "string" && STATES.has(value);
}

/** The account's state from the view, or null when the account doesn't exist. */
export async function getAccess(sql: SqlTag, libraryId: string): Promise<Access | null> {
  const rows = await sql<{ state: string; live: boolean }>`
    select state, live from library_access where library_id = ${libraryId}
  `;
  const row = rows[0];
  if (!row) return null;
  // An unknown state (a newer view than this code) is treated as the strictest.
  return { state: isAccountState(row.state) ? row.state : "suspended", live: row.live === true };
}

/**
 * Whether the owner may change anything (save, delete, claim a name, change a
 * factor). Lapsed, suspended and deleting accounts are read-only; signing in,
 * signing out and cancelling a deletion stay open to every state.
 */
export function canWrite(state: AccountState): boolean {
  return state === "active" || state === "grace" || state === "unpaid";
}

/** Why a write was refused, in words the owner can act on. */
export function readOnlyMessage(state: AccountState): string {
  switch (state) {
    case "suspended":
      return "Your account is suspended, so it can't be changed. Your pages are offline.";
    case "deleting":
      return "Your account is being deleted. Cancel the deletion in My creations to make changes.";
    case "lapsed":
      return "Your subscription ended, so your account is read-only. Resubscribe to make changes.";
    default:
      return "Your account can't be changed right now.";
  }
}

/**
 * Whether `/i/<id>` serves an account's images. Only deleting and suspended
 * accounts are refused: a lapsed or unpaid owner still sees their own images
 * in the studio, and the pages around them are already offline.
 */
export function servesImages(state: AccountState): boolean {
  return state !== "deleting" && state !== "suspended";
}
