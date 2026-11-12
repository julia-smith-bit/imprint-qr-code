/**
 * Passcode, recovery-key and security-event rules, written against a bare
 * SQL tag so they run the same on Neon, PGLite and in tests. The server
 * functions (account.functions.ts, creations.functions.ts) add the request
 * checks around them: same-origin, rate limits, sessions.
 *
 * Rules (plans/account-security.md):
 * - Data belongs to the library id, never to a passcode, so a new passcode
 *   opens the same pages. Replacing it overwrites the hash (the old one stops
 *   working at once) and bumps `session_version` (every other device signs out).
 * - A recovery key resets a lost passcode. Using it burns it, issues a new
 *   one, signs out every device and freezes high-value actions for 72 hours.
 */
import {
  generatePasscode,
  generateRecoveryKey,
  normalizePasscode,
  normalizeRecoveryKey,
  passcodeHash,
  passcodeHmac,
  recoveryKeyHmac,
} from "./library.ts";
import { usernameKey } from "./username.ts";

/** The tagged-template query surface of `@/lib/db` (kept local for tests). */
export type SqlTag = <T = Record<string, unknown>>(
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<T[]>;

export const FREEZE_MS = 72 * 60 * 60 * 1000;

export type SecurityEventKind =
  | "passcode_replaced"
  | "all_devices_locked"
  | "recovery_key_created"
  | "recovery_key_used"
  | "passkey_added"
  | "passkey_removed"
  | "email_added"
  | "email_removed"
  | "email_recovery_started"
  | "email_recovery_cancelled"
  | "email_recovery_used"
  | "company_name_granted"
  | "company_name_revoked";

/** Postgres unique violation, from either driver. */
export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === "23505";
}

export type UnlockedLibrary = { id: string; username: string | null; sessionVersion: number };

/**
 * The library a passcode opens, or null. A library still on the pre-pepper
 * hash is upgraded in place, since only now is the plaintext at hand.
 */
export async function findByPasscode(
  sql: SqlTag,
  normalized: string,
  pepper: string,
): Promise<UnlockedLibrary | null> {
  const hmac = await passcodeHmac(normalized, pepper);
  const legacy = await passcodeHash(normalized);
  const rows = await sql<{
    id: string;
    username: string | null;
    session_version: number;
    code_hmac: string | null;
  }>`
    select id, username, session_version, code_hmac from libraries
    where code_hmac = ${hmac} or code_hash = ${legacy}
    limit 1
  `;
  const row = rows[0];
  if (!row) return null;
  if (row.code_hmac !== hmac) {
    await sql`
      update libraries set code_hmac = ${hmac}, code_hash = null
      where id = ${row.id} and code_hash = ${legacy}
    `;
  }
  return { id: row.id, username: row.username, sessionVersion: Number(row.session_version) };
}

/** Whether `passcode` is this library's current passcode (the step-up proof). */
export async function passcodeMatches(
  sql: SqlTag,
  libraryId: string,
  passcode: string,
  pepper: string,
): Promise<boolean> {
  const normalized = normalizePasscode(String(passcode ?? "").slice(0, 64));
  const found = await findByPasscode(sql, normalized, pepper);
  return found?.id === libraryId;
}

/**
 * Give the library a fresh passcode and sign out every device. Returns the
 * plaintext (shown once) and the new session version for this device.
 */
export async function setNewPasscode(
  sql: SqlTag,
  libraryId: string,
  pepper: string,
): Promise<{ passcode: string; sessionVersion: number } | null> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const passcode = generatePasscode();
    let rows: { session_version: number }[];
    try {
      rows = await sql<{ session_version: number }>`
        update libraries
        set code_hmac = ${await passcodeHmac(normalizePasscode(passcode), pepper)},
            code_hash = null,
            session_version = session_version + 1
        where id = ${libraryId}
        returning session_version
      `;
    } catch (error) {
      if (isUniqueViolation(error)) continue; // astronomically unlikely collision
      throw error;
    }
    const row = rows[0];
    return row ? { passcode, sessionVersion: Number(row.session_version) } : null;
  }
  throw new Error("Could not make a new passcode. Try again.");
}

/**
 * Replace the library's recovery key (any old one stops working). Inside a
 * transaction a 2^-125 collision aborts it rather than retrying; that's fine.
 */
export async function issueRecoveryKey(
  sql: SqlTag,
  libraryId: string,
  pepper: string,
): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const key = generateRecoveryKey();
    const hmac = await recoveryKeyHmac(normalizeRecoveryKey(key), pepper);
    try {
      await sql`
        insert into recovery_keys (library_id, key_hmac)
        values (${libraryId}, ${hmac})
        on conflict (library_id) do update
          set key_hmac = excluded.key_hmac, created_at = now()
      `;
      return key;
    } catch (error) {
      if (isUniqueViolation(error)) continue;
      throw error;
    }
  }
  throw new Error("Could not make a recovery key. Try again.");
}

export async function recordEvent(
  sql: SqlTag,
  libraryId: string,
  kind: SecurityEventKind,
): Promise<void> {
  await sql`insert into security_events (library_id, kind) values (${libraryId}, ${kind})`;
}

export type NewAccount = { libraryId: string; passcode: string; recoveryKey: string };

/**
 * A new account and both of its secrets, all or nothing: run it inside a
 * transaction. The passcode and the recovery key are issued together, so no
 * account ever exists without a way back in (plans/master-plan.md phase 1).
 *
 * Returns null when the username is already taken (by key) or, astronomically
 * rarely, when the id or passcode collides; the caller tells the two apart.
 */
export async function insertAccount(
  tx: SqlTag,
  input: { libraryId: string; username: string; passcode: string },
  pepper: string,
): Promise<NewAccount | null> {
  // The registry's claim rule first, so a held or reserved name reads as taken
  // rather than failing the transaction (the trigger refuses it either way).
  if (!(await usernameClaimable(tx, input.username, input.libraryId))) return null;
  const codeHmac = await passcodeHmac(normalizePasscode(input.passcode), pepper);
  // `on conflict do nothing` covers every unique key (username_key, id,
  // code_hmac) without aborting the transaction.
  const rows = await tx<{ id: string }>`
    insert into libraries (id, code_hmac, username)
    values (${input.libraryId}, ${codeHmac}, ${input.username})
    on conflict do nothing
    returning id
  `;
  if (!rows[0]) return null;
  await recordUsernameEvent(tx, input.username, input.libraryId, "assigned");
  const recoveryKey = await issueRecoveryKey(tx, input.libraryId, pepper);
  await recordEvent(tx, input.libraryId, "recovery_key_created");
  return { libraryId: input.libraryId, passcode: input.passcode, recoveryKey };
}

/**
 * Whether `libraryId` may take this name under the registry's claim rule
 * (`username_claimable`, migration 0019): no row, available, already this
 * account's, or let go by this account in a rename. `libraryId` is null for an
 * account not made yet. Held and reserved names read as taken, without saying
 * why.
 */
export async function usernameClaimable(
  sql: SqlTag,
  username: string,
  libraryId: string | null,
): Promise<boolean> {
  const rows = await sql<{ ok: boolean }>`
    select username_claimable(${usernameKey(username)}, ${libraryId}::text) as ok
  `;
  return rows[0]?.ok === true;
}

export type UsernameEvent = "assigned" | "released" | "claimed" | "transferred" | "renamed" | "reclaimed";

/** One line of a name's ownership history (append-only). */
export async function recordUsernameEvent(
  sql: SqlTag,
  username: string,
  libraryId: string | null,
  event: UsernameEvent,
  detail: string | null = null,
): Promise<void> {
  await sql`
    insert into username_events (username, library_id, event, detail)
    values (${username}, ${libraryId}, ${event}, ${detail})
  `;
}

/**
 * Give a library made before usernames its first name. Run inside a
 * transaction. Returns "set", "taken" (by key, or held or reserved), or
 * "already" when the library has a name (names never change once set).
 */
export async function claimFirstUsername(
  tx: SqlTag,
  libraryId: string,
  username: string,
): Promise<"set" | "taken" | "already"> {
  const current = await tx<{ username: string | null }>`
    select username from libraries where id = ${libraryId} for update
  `;
  if (!current[0]) return "already";
  if (current[0].username) return "already";
  if (!(await usernameClaimable(tx, username, libraryId))) return "taken";
  const others = await tx`
    select 1 from libraries where username_key = ${usernameKey(username)} and id <> ${libraryId}
  `;
  if (others.length > 0) return "taken";
  await tx`update libraries set username = ${username} where id = ${libraryId}`;
  await recordUsernameEvent(tx, username, libraryId, "assigned");
  return "set";
}

export type RecoveredLibrary = {
  libraryId: string;
  username: string;
  passcode: string;
  recoveryKey: string;
  sessionVersion: number;
};

/**
 * After a recovery has proven who's asking: a new passcode and recovery key,
 * every device signed out, high-value actions frozen, and the event logged.
 * Run inside a transaction, so a failure leaves the old passcode working.
 */
export async function resetAfterRecovery(
  tx: SqlTag,
  libraryId: string,
  pepper: string,
  kind: "recovery_key_used" | "email_recovery_used",
  now: Date,
): Promise<RecoveredLibrary | null> {
  const passcode = generatePasscode();
  const rows = await tx<{ username: string | null; session_version: number }>`
    update libraries
    set code_hmac = ${await passcodeHmac(normalizePasscode(passcode), pepper)},
        code_hash = null,
        session_version = session_version + 1,
        value_frozen_until = ${new Date(now.getTime() + FREEZE_MS).toISOString()}
    where id = ${libraryId}
    returning username, session_version
  `;
  const row = rows[0];
  if (!row?.username) return null;
  const recoveryKey = await issueRecoveryKey(tx, libraryId, pepper);
  // Whatever recovery ran, none other stays in flight.
  await tx`delete from email_recoveries where library_id = ${libraryId}`;
  await recordEvent(tx, libraryId, kind);
  return {
    libraryId,
    username: row.username,
    passcode,
    recoveryKey,
    sessionVersion: Number(row.session_version),
  };
}

/**
 * Burn the key and reset the library, or null when the username and key
 * don't belong together. Run inside a transaction: the delete is what makes
 * a key single-use, even when two requests race.
 */
export async function recoverWithKey(
  tx: SqlTag,
  input: { username: string; recoveryKey: string },
  pepper: string,
  now: Date,
): Promise<RecoveredLibrary | null> {
  const hmac = await recoveryKeyHmac(normalizeRecoveryKey(input.recoveryKey), pepper);
  const burned = await tx<{ library_id: string }>`
    delete from recovery_keys
    where key_hmac = ${hmac}
      and library_id = (select id from libraries where username_key = ${usernameKey(input.username)})
    returning library_id
  `;
  const libraryId = burned[0]?.library_id;
  if (!libraryId) return null;
  return resetAfterRecovery(tx, libraryId, pepper, "recovery_key_used", now);
}

export type SecurityEvent = { kind: SecurityEventKind; at: string };

export type SecurityState = {
  hasRecoveryKey: boolean;
  recoveryKeyCreatedAt: string | null;
  /** ISO time high-value actions unfreeze, when a recent recovery froze them. */
  frozenUntil: string | null;
  events: SecurityEvent[];
};

function iso(value: string | Date): string {
  return new Date(value).toISOString();
}

export async function securityState(
  sql: SqlTag,
  libraryId: string,
  now: Date,
): Promise<SecurityState> {
  const [keys, libraries, events] = await Promise.all([
    sql<{ created_at: string | Date }>`
      select created_at from recovery_keys where library_id = ${libraryId}
    `,
    sql<{ value_frozen_until: string | Date | null }>`
      select value_frozen_until from libraries where id = ${libraryId}
    `,
    sql<{ kind: SecurityEventKind; created_at: string | Date }>`
      select kind, created_at from security_events
      where library_id = ${libraryId}
      order by created_at desc, id desc
      limit 10
    `,
  ]);
  const frozen = libraries[0]?.value_frozen_until;
  return {
    hasRecoveryKey: keys.length > 0,
    recoveryKeyCreatedAt: keys[0] ? iso(keys[0].created_at) : null,
    frozenUntil: frozen && new Date(frozen) > now ? iso(frozen) : null,
    events: events.map((row) => ({ kind: row.kind, at: iso(row.created_at) })),
  };
}

export async function isFrozen(sql: SqlTag, libraryId: string, now: Date): Promise<boolean> {
  const rows = await sql<{ frozen: boolean }>`
    select coalesce(value_frozen_until > ${now.toISOString()}, false) as frozen
    from libraries where id = ${libraryId}
  `;
  return Boolean(rows[0]?.frozen);
}
