import { isStoredUsernameShape } from "./username.ts";

/**
 * The account last unlocked on this device, so the unlock form can say
 * "Welcome back, @name" and whether the 7-day session simply ran out
 * (plans/master-plan.md phase 1). Only the public username and the session's
 * end are kept: never the passcode, and nothing the server trusts.
 */
export type LastAccount = { username: string; expiresAt: number };

const KEY = "identicuz-last-account";

/** Parse what was stored; anything malformed reads as nothing. */
export function parseLastAccount(raw: string | null): LastAccount | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<LastAccount> | null;
    if (
      value &&
      typeof value.username === "string" &&
      isStoredUsernameShape(value.username) &&
      typeof value.expiresAt === "number" &&
      Number.isFinite(value.expiresAt)
    ) {
      return { username: value.username, expiresAt: value.expiresAt };
    }
  } catch {
    // not JSON
  }
  return null;
}

export function readLastAccount(): LastAccount | null {
  try {
    return parseLastAccount(localStorage.getItem(KEY));
  } catch {
    return null; // storage blocked
  }
}

export function rememberLastAccount(account: LastAccount): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(account));
  } catch {
    // storage blocked: the form just won't greet by name
  }
}

/** "Not you?", or Lock on this device (it may be a shared computer). */
export function forgetLastAccount(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked
  }
}
