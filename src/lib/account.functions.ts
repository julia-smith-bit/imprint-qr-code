import { createServerFn } from "@tanstack/react-start";
import { CREATION_ID_LENGTH, randomId } from "@/lib/creations";
import { generatePasscode, normalizePasscode, passcodeHash } from "@/lib/library";
import { DB_LIMITS } from "@/lib/rate-limit";
import { normalizeUsername, usernameProblem } from "@/lib/username";

// ---------- shared server helpers (dynamic imports keep them out of the client)

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function guard() {
  return import("@/lib/guard.server");
}

async function sessions() {
  return import("@/lib/session.server");
}

const SLOW_DOWN = "Too many tries. Wait a while and try again.";
const TAKEN = "That username is taken. Try another.";
const LOCKED = "Unlock My creations with your passcode first.";

type Sql = Awaited<ReturnType<typeof db>>;

async function usernameTaken(sql: Sql, username: string): Promise<boolean> {
  const rows = await sql`select 1 from libraries where username = ${username}`;
  return rows.length > 0;
}

/** Normalize and validate, or throw the reason as a friendly message. */
function requireUsername(value: unknown): string {
  const username = normalizeUsername(String(value ?? "").slice(0, 64));
  const problem = usernameProblem(username);
  if (problem) throw new Error(problem);
  return username;
}

// ---------- username availability

export type UsernameCheck = {
  username: string;
  state: "available" | "taken" | "invalid";
  message: string | null;
};

export const checkUsername = createServerFn({ method: "GET" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<UsernameCheck> => {
    const username = normalizeUsername(String(data.username ?? "").slice(0, 64));
    const problem = usernameProblem(username);
    if (problem) return { username, state: "invalid", message: problem };
    const { enforceLimit } = await guard();
    await enforceLimit("check-username", DB_LIMITS.checkUsername, SLOW_DOWN);
    // Usernames are public handles, so saying one is taken reveals nothing secret.
    return (await usernameTaken(await db(), username))
      ? { username, state: "taken", message: TAKEN }
      : { username, state: "available", message: null };
  });

// ---------- create an account (the only way a library is made)

export type NewPasscodeResult = { username: string; passcode: string; expiresAt: number };

export const createAccount = createServerFn({ method: "POST" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<NewPasscodeResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const username = requireUsername(data.username);
    const { getSession, startSession } = await sessions();
    const current = await getSession();
    if (current) {
      throw new Error(
        current.username
          ? `You're already signed in as @${current.username}.`
          : "You're already signed in. Choose a username in My creations.",
      );
    }
    await enforceLimit(
      "create-account",
      DB_LIMITS.createAccount,
      "Too many new accounts from this network. Try again later.",
    );

    const sql = await db();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const passcode = generatePasscode();
      const libraryId = randomId(CREATION_ID_LENGTH);
      // `on conflict do nothing` covers both unique keys: a taken username, or
      // an (astronomically unlikely) id/passcode collision worth retrying.
      const rows = await sql<{ id: string }>`
        insert into libraries (id, code_hash, username)
        values (${libraryId}, ${await passcodeHash(normalizePasscode(passcode))}, ${username})
        on conflict do nothing
        returning id
      `;
      if (rows[0]) {
        return { username, passcode, expiresAt: startSession(libraryId, 1) };
      }
      if (await usernameTaken(sql, username)) throw new Error(TAKEN);
    }
    throw new Error("Could not create your account. Try again.");
  });

// ---------- claim a username (libraries made before usernames existed)

export const claimUsername = createServerFn({ method: "POST" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<{ username: string }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const { getSession } = await sessions();
    const current = await getSession();
    if (!current) throw new Error(LOCKED);
    if (current.username) {
      throw new Error(`Your username is already @${current.username}.`);
    }
    const username = requireUsername(data.username);
    await enforceLimit("claim-username", DB_LIMITS.claimUsername, SLOW_DOWN);

    const sql = await db();
    let rows: { username: string }[];
    try {
      // `username is null`: once set, a username never changes.
      rows = await sql<{ username: string }>`
        update libraries set username = ${username}
        where id = ${current.libraryId} and username is null
        returning username
      `;
    } catch (error) {
      if (await usernameTaken(sql, username)) throw new Error(TAKEN);
      throw error;
    }
    if (!rows[0]) throw new Error("Your username is already set.");
    return { username };
  });

// ---------- session controls

/** Sign out every device, this one included. */
export const lockAllDevices = createServerFn({ method: "POST" }).handler(async () => {
  const { assertSameOrigin } = await guard();
  assertSameOrigin();
  const { endSession, getSession } = await sessions();
  const current = await getSession();
  if (current) {
    const sql = await db();
    await sql`
      update libraries set session_version = session_version + 1
      where id = ${current.libraryId}
    `;
  }
  endSession();
  return { ok: true };
});

/**
 * Replace a passcode that may have leaked: the old one stops working and every
 * other device is signed out. This device stays signed in with the new code.
 */
export const replacePasscode = createServerFn({ method: "POST" }).handler(
  async (): Promise<NewPasscodeResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const { getSession, startSession } = await sessions();
    const current = await getSession();
    if (!current) throw new Error(LOCKED);
    if (!current.username) throw new Error("Choose a username first.");
    await enforceLimit(
      "replace-passcode",
      DB_LIMITS.rotatePasscode,
      SLOW_DOWN,
      current.libraryId,
    );

    const sql = await db();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const passcode = generatePasscode();
      let rows: { session_version: number }[];
      try {
        rows = await sql<{ session_version: number }>`
          update libraries
          set code_hash = ${await passcodeHash(normalizePasscode(passcode))},
              session_version = session_version + 1
          where id = ${current.libraryId}
          returning session_version
        `;
      } catch {
        continue; // astronomically unlikely passcode collision: try again
      }
      const row = rows[0];
      if (!row) throw new Error(LOCKED);
      return {
        username: current.username,
        passcode,
        expiresAt: startSession(current.libraryId, Number(row.session_version)),
      };
    }
    throw new Error("Could not replace your passcode. Try again.");
  },
);
