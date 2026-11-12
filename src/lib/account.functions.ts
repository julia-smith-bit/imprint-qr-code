import { createServerFn } from "@tanstack/react-start";
import type { EmailStatus } from "@/lib/account-email";
import type { SecurityState } from "@/lib/account-security";
import { CREATION_ID_LENGTH, randomId } from "@/lib/creations";
import { generatePasscode } from "@/lib/library";
import { DB_LIMITS } from "@/lib/rate-limit";
import {
  isStoredUsernameShape,
  normalizeUsername,
  usernameKey,
  usernameProblem,
} from "@/lib/username";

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

async function security() {
  return import("@/lib/account-security");
}

async function securityEvents() {
  return import("@/lib/security-events.server");
}

async function secrets() {
  return import("@/lib/secrets.server");
}

async function protectedNames() {
  return import("@/lib/protected-names");
}

const SLOW_DOWN = "Too many tries. Wait a while and try again.";
const TAKEN = "That username is taken. Try another.";
const LOCKED = "Unlock My creations with your passcode first.";

type Sql = Awaited<ReturnType<typeof db>>;

/**
 * Whether someone new can't have this name: owned (by key, so "john-doe",
 * "john_doe" and "johndoe" are one name), held or reserved in the registry.
 * Held and reserved names get the same answer as taken, never the reason.
 */
async function usernameTaken(sql: Sql, username: string): Promise<boolean> {
  const { usernameClaimable } = await security();
  return !(await usernameClaimable(sql, username, null));
}

/** Normalize and validate a name being picked, or throw the reason as a friendly message. */
async function requireUsername(value: unknown): Promise<string> {
  const username = normalizeUsername(String(value ?? "").slice(0, 64));
  const problem = usernameProblem(username);
  if (problem) throw new Error(problem);
  const { protectedMatch, protectedProblem } = await protectedNames();
  const match = protectedMatch(username);
  if (match) throw new Error(protectedProblem(match, username));
  return username;
}

// ---------- username availability

export type UsernameCheck = {
  username: string;
  state: "available" | "taken" | "invalid" | "protected";
  message: string | null;
  /** For "protected": the company, and whether this is its own handle. */
  company?: { key: string; name: string; handle: string; exact: boolean };
};

export const checkUsername = createServerFn({ method: "GET" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<UsernameCheck> => {
    const username = normalizeUsername(String(data.username ?? "").slice(0, 64));
    const problem = usernameProblem(username);
    if (problem) return { username, state: "invalid", message: problem };
    const { protectedMatch, protectedProblem } = await protectedNames();
    const match = protectedMatch(username);
    if (match) {
      return {
        username,
        state: "protected",
        message: protectedProblem(match, username),
        company: {
          key: match.company.key,
          name: match.company.name,
          handle: match.handle,
          exact: match.kind === "exact",
        },
      };
    }
    const { enforceLimit } = await guard();
    await enforceLimit("check-username", DB_LIMITS.checkUsername, SLOW_DOWN);
    // Usernames are public handles, so saying one is taken reveals nothing secret.
    return (await usernameTaken(await db(), username))
      ? { username, state: "taken", message: TAKEN }
      : { username, state: "available", message: null };
  });

// ---------- create an account (the only way a library is made)

export type NewPasscodeResult = { username: string; passcode: string; expiresAt: number };

/** A new account: the passcode and the recovery key, each shown once. */
export type NewAccountResult = NewPasscodeResult & { recoveryKey: string };

export const createAccount = createServerFn({ method: "POST" })
  .validator((input: { username: string }) => input)
  .handler(async ({ data }): Promise<NewAccountResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const username = await requireUsername(data.username);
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
    const pepper = (await secrets()).passcodePepper();
    const { withTransaction } = await import("@/lib/db");
    const { insertAccount } = await security();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      // The account, its passcode and its recovery key, all or nothing.
      const created = await withTransaction((tx) =>
        insertAccount(
          tx,
          { libraryId: randomId(CREATION_ID_LENGTH), username, passcode: generatePasscode() },
          pepper,
        ),
      );
      if (created) {
        return {
          username,
          passcode: created.passcode,
          recoveryKey: created.recoveryKey,
          expiresAt: startSession(created.libraryId, 1),
        };
      }
      // Taken, or an (astronomically unlikely) id/passcode collision worth retrying.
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
    const { requireActiveSession } = await sessions();
    const current = await requireActiveSession(LOCKED);
    if (current.username) {
      throw new Error(`Your username is already @${current.username}.`);
    }
    const username = await requireUsername(data.username);
    await enforceLimit("claim-username", DB_LIMITS.claimUsername, SLOW_DOWN);

    const { withTransaction } = await import("@/lib/db");
    const { claimFirstUsername, isUniqueViolation } = await security();
    let outcome: "set" | "taken" | "already";
    try {
      // The name, the registry row and its history, all or nothing.
      outcome = await withTransaction((tx) => claimFirstUsername(tx, current.libraryId, username));
    } catch (error) {
      // Someone took it between the check and the write.
      if (isUniqueViolation(error)) throw new Error(TAKEN);
      throw error;
    }
    if (outcome === "taken") throw new Error(TAKEN);
    if (outcome === "already") throw new Error("Your username is already set.");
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
    await (await securityEvents()).logSecurityEvent(sql, current.libraryId, "all_devices_locked");
  }
  endSession();
  return { ok: true };
});

export type StepUpInput = { proof: { passcode: string } };

/**
 * Replace a passcode that may have leaked: the old one stops working and every
 * other device is signed out. This device stays signed in with the new code.
 * Needs the current passcode, so a borrowed or forgotten browser can't use it
 * to lock the owner out.
 */
export const replacePasscode = createServerFn({ method: "POST" })
  .validator((input: StepUpInput) => input)
  .handler(async ({ data }): Promise<NewPasscodeResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const { requireActiveSession, startSession } = await sessions();
    const current = await requireActiveSession(LOCKED);
    if (!current.username) throw new Error("Choose a username first.");
    await enforceLimit(
      "replace-passcode",
      DB_LIMITS.rotatePasscode,
      SLOW_DOWN,
      current.libraryId,
    );
    const { requireStepUp } = await import("@/lib/step-up.server");
    await requireStepUp(current.libraryId, data?.proof);

    const sql = await db();
    const { setNewPasscode } = await security();
    const result = await setNewPasscode(sql, current.libraryId, (await secrets()).passcodePepper());
    if (!result) throw new Error(LOCKED);
    await cancelPendingRecovery(sql, current.libraryId);
    await (await securityEvents()).logSecurityEvent(sql, current.libraryId, "passcode_replaced");
    return {
      username: current.username,
      passcode: result.passcode,
      expiresAt: startSession(current.libraryId, result.sessionVersion),
    };
  });

/** Proving the passcode cancels an email recovery someone else may have started. */
async function cancelPendingRecovery(sql: Sql, libraryId: string): Promise<void> {
  const { cancelEmailRecovery } = await import("@/lib/account-email");
  if (await cancelEmailRecovery(sql, libraryId)) {
    await (await securityEvents()).logSecurityEvent(sql, libraryId, "email_recovery_cancelled");
  }
}

// ---------- recovery key

export type RecoveryKeyResult = { username: string; recoveryKey: string };

/** Make (or replace) the recovery key. Shown once; any older key stops working. */
export const createRecoveryKey = createServerFn({ method: "POST" })
  .validator((input: StepUpInput) => input)
  .handler(async ({ data }): Promise<RecoveryKeyResult> => {
    const { assertSameOrigin } = await guard();
    assertSameOrigin();
    const { requireActiveSession } = await sessions();
    const current = await requireActiveSession(LOCKED);
    if (!current.username) throw new Error("Choose a username first.");
    const { requireStepUp } = await import("@/lib/step-up.server");
    await requireStepUp(current.libraryId, data?.proof);

    const sql = await db();
    const { issueRecoveryKey } = await security();
    const recoveryKey = await issueRecoveryKey(
      sql,
      current.libraryId,
      (await secrets()).passcodePepper(),
    );
    await (await securityEvents()).logSecurityEvent(sql, current.libraryId, "recovery_key_created");
    return { username: current.username, recoveryKey };
  });

export type RecoveredResult = {
  username: string;
  passcode: string;
  recoveryKey: string;
  expiresAt: number;
};

const NO_MATCH = "That username and recovery key don't match.";

/**
 * Lost passcode: the username plus the recovery key set a new passcode and a
 * new key, sign out every device and pause high-value actions for 72 hours.
 */
export const recoverWithKey = createServerFn({ method: "POST" })
  .validator((input: { username: string; recoveryKey: string }) => input)
  .handler(async ({ data }): Promise<RecoveredResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await enforceLimit("recover", DB_LIMITS.recover, SLOW_DOWN);
    await enforceLimit("unlock-daily", DB_LIMITS.unlockDaily, "Too many tries today. Try again tomorrow.");
    const username = normalizeUsername(String(data.username ?? "").slice(0, 64));
    const { isRecoveryKeyShape, normalizeRecoveryKey } = await import("@/lib/library");
    const recoveryKey = normalizeRecoveryKey(String(data.recoveryKey ?? "").slice(0, 64));
    if (!isStoredUsernameShape(username) || !isRecoveryKeyShape(recoveryKey)) throw new Error(NO_MATCH);
    await enforceLimit("recover-user", DB_LIMITS.recoverPerUser, SLOW_DOWN, usernameKey(username));

    const { withTransaction } = await import("@/lib/db");
    const { recoverWithKey: recover } = await security();
    const pepper = (await secrets()).passcodePepper();
    const result = await withTransaction((tx) =>
      recover(tx, { username, recoveryKey }, pepper, new Date()),
    );
    if (!result) throw new Error(NO_MATCH);
    await (await securityEvents()).alertOwner(await db(), result.libraryId, "recovery_key_used");
    const { startSession } = await sessions();
    return {
      username: result.username,
      passcode: result.passcode,
      recoveryKey: result.recoveryKey,
      expiresAt: startSession(result.libraryId, result.sessionVersion),
    };
  });

// ---------- security overview ("My creations" → Security)

export type SecurityOverview = SecurityState & {
  /** Whether this deployment can send email (production needs Resend set up). */
  emailAvailable: boolean;
  email: EmailStatus;
  /** An email recovery whose link was opened, counting down to its reset. */
  pendingRecovery: { readyAt: string } | null;
};

export const getSecurityOverview = createServerFn({ method: "GET" }).handler(
  async (): Promise<SecurityOverview> => {
    const { getSession } = await sessions();
    const current = await getSession();
    if (!current) throw new Error(LOCKED);
    const sql = await db();
    const now = new Date();
    const { securityState } = await security();
    const { emailStatus, pendingEmailRecovery } = await import("@/lib/account-email");
    const { emailFeaturesEnabled } = await import("@/lib/mail.server");
    const emailAvailable = emailFeaturesEnabled();
    const [state, email, pendingRecovery] = await Promise.all([
      securityState(sql, current.libraryId, now),
      emailAvailable
        ? emailStatus(sql, current.libraryId, (await secrets()).emailKeys())
        : Promise.resolve(null),
      pendingEmailRecovery(sql, current.libraryId, now),
    ]);
    return { ...state, emailAvailable, email, pendingRecovery };
  },
);

/** "That wasn't me": stop an email recovery counting down. */
export const cancelRecovery = createServerFn({ method: "POST" }).handler(async () => {
  const { assertSameOrigin } = await guard();
  assertSameOrigin();
  const { getSession } = await sessions();
  const current = await getSession();
  if (!current) throw new Error(LOCKED);
  await cancelPendingRecovery(await db(), current.libraryId);
  return { ok: true };
});
