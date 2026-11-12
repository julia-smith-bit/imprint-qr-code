import { createServerFn } from "@tanstack/react-start";
import { DB_LIMITS } from "@/lib/rate-limit";
import { isStoredUsernameShape, normalizeUsername, usernameKey } from "@/lib/username";
import type { RecoveredResult, StepUpInput } from "@/lib/account.functions";

/**
 * The optional email (plans/account-security.md, phase C): add and confirm
 * it, remove it, and the last-resort recovery that waits 72 hours. Every
 * function refuses while mail isn't set up (`emailFeaturesEnabled`).
 */

// ---------- shared server helpers (dynamic imports keep them out of the client)

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function guard() {
  return import("@/lib/guard.server");
}

async function email() {
  return import("@/lib/account-email");
}

async function events() {
  return import("@/lib/security-events.server");
}

async function keys() {
  return (await import("@/lib/secrets.server")).emailKeys();
}

const LOCKED = "Unlock My creations with your passcode first.";
const SLOW_DOWN = "Too many tries. Wait a while and try again.";
const UNAVAILABLE = "Email isn't available yet.";
const FROZEN =
  "Your account was just recovered, so email changes are paused for 72 hours. " +
  "This protects you if someone else did the recovery.";

async function requireMail(): Promise<typeof import("@/lib/mail.server")> {
  const mail = await import("@/lib/mail.server");
  if (!mail.emailFeaturesEnabled()) throw new Error(UNAVAILABLE);
  return mail;
}

/** The signed-in library, with a username, and not frozen by a recent recovery. */
async function owner(options: { allowFrozen?: boolean } = {}) {
  // Every caller changes something, so read-only accounts are refused here.
  const { requireActiveSession } = await import("@/lib/session.server");
  const current = await requireActiveSession(LOCKED);
  if (!current.username) throw new Error("Choose a username first.");
  if (!options.allowFrozen) {
    const { isFrozen } = await import("@/lib/account-security");
    if (await isFrozen(await db(), current.libraryId, new Date())) throw new Error(FROZEN);
  }
  return { libraryId: current.libraryId, username: current.username };
}

// ---------- the address

/** Store the address unverified and email it a six-digit code. */
export const addEmail = createServerFn({ method: "POST" })
  .validator((input: StepUpInput & { email: string }) => input)
  .handler(async ({ data }): Promise<{ sentTo: string }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const mail = await requireMail();
    const { libraryId } = await owner();
    const { isEmailShape, maskEmail, normalizeEmail, startEmailVerification } = await email();
    const address = normalizeEmail(data.email);
    if (!isEmailShape(address)) throw new Error("Enter an email address like name@example.com.");
    await enforceLimit("email-code", DB_LIMITS.emailCode, SLOW_DOWN, libraryId);
    const { requireStepUp } = await import("@/lib/step-up.server");
    await requireStepUp(libraryId, data.proof);

    const started = await startEmailVerification(await db(), libraryId, address, await keys(), new Date());
    if (!started.ok) throw new Error("Remove your current email first.");
    const sent = await mail.sendMail({
      to: address,
      subject: `${started.code} is your Identicuz confirmation code`,
      text:
        `Enter ${started.code} in My creations to confirm this address for your Identicuz ` +
        `account's security alerts and recovery. The code works for 15 minutes.\n\n` +
        `If you didn't ask for this, ignore this email.\n`,
    });
    if (!sent) throw new Error("Could not send the code. Try again in a moment.");
    return { sentTo: maskEmail(address) };
  });

export const verifyEmail = createServerFn({ method: "POST" })
  .validator((input: { code: string }) => input)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    await enforceLimit("email-verify", DB_LIMITS.emailVerify, SLOW_DOWN, libraryId);
    const sql = await db();
    const { confirmEmailVerification } = await email();
    const result = await confirmEmailVerification(sql, libraryId, data.code, await keys(), new Date());
    if (result === "wrong") throw new Error("That code isn't right. Check the email and try again.");
    if (result === "expired") throw new Error("That code expired. Send a new one.");
    await (await events()).logSecurityEvent(sql, libraryId, "email_added");
    return { ok: true };
  });

/** Remove the address. The alert goes out first, so the old address hears about it. */
export const removeEmail = createServerFn({ method: "POST" })
  .validator((input: StepUpInput) => input)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { assertSameOrigin } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    const { requireStepUp } = await import("@/lib/step-up.server");
    await requireStepUp(libraryId, data.proof);
    const sql = await db();
    const { emailStatus, removeEmail: remove } = await email();
    const status = await emailStatus(sql, libraryId, await keys());
    if (status?.verified) await (await events()).logSecurityEvent(sql, libraryId, "email_removed");
    await remove(sql, libraryId);
    return { ok: true };
  });

// ---------- last-resort recovery

const RECOVERY_SENT =
  "If that username has this confirmed email, a recovery link is on its way. " +
  "It works for an hour.";

/** Always the same answer, so nobody can probe which account has which address. */
export const requestEmailRecovery = createServerFn({ method: "POST" })
  .validator((input: { username: string; email: string }) => input)
  .handler(async ({ data }): Promise<{ message: string }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const mail = await requireMail();
    await enforceLimit("recover", DB_LIMITS.recover, SLOW_DOWN);
    const username = normalizeUsername(String(data.username ?? "").slice(0, 64));
    const { isEmailShape, normalizeEmail, requestEmailRecovery: request } = await email();
    const address = normalizeEmail(data.email);
    if (!isStoredUsernameShape(username) || !isEmailShape(address)) return { message: RECOVERY_SENT };
    await enforceLimit("recover-user", DB_LIMITS.recoverPerUser, SLOW_DOWN, usernameKey(username));

    const started = await request(await db(), { username, email: address }, await keys(), new Date());
    if (started) {
      // The token rides in the fragment, which browsers never send to a server.
      await mail.sendMail({
        to: started.email,
        subject: "Recover your Identicuz account",
        text:
          `Someone asked to recover @${username} on Identicuz. Open this link within an hour ` +
          `to start it:\n\n${mail.siteOrigin()}/recover#t=${started.token}\n\n` +
          `For your safety, the reset happens 72 hours after the link is opened. ` +
          `Unlocking with your passcode in that time cancels it.\n\n` +
          `If this wasn't you, ignore this email: nothing changes unless the link is opened.\n`,
      });
    }
    return { message: RECOVERY_SENT };
  });

export type RecoveryLinkStatus =
  | { state: "invalid" }
  | { state: "waiting"; readyAt: string }
  | { state: "ready" };

/** Opening the emailed link starts the 72-hour wait, then reports where it is. */
export const openRecoveryLink = createServerFn({ method: "POST" })
  .validator((input: { token: string }) => input)
  .handler(async ({ data }): Promise<RecoveryLinkStatus> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    const mail = await requireMail();
    await enforceLimit("recover", DB_LIMITS.recover, SLOW_DOWN);
    const sql = await db();
    const { openEmailRecovery, verifiedEmail } = await email();
    const link = await openEmailRecovery(sql, String(data.token ?? ""), await keys(), new Date());
    if (link.state === "invalid") return link;
    if (link.state === "ready") return { state: "ready" };
    if (link.justScheduled) {
      const { recordEvent } = await import("@/lib/account-security");
      await recordEvent(sql, link.libraryId, "email_recovery_started");
      const to = await verifiedEmail(sql, link.libraryId, await keys());
      if (to) {
        await mail.sendMail({
          to,
          subject: "Your Identicuz account will be recovered in 72 hours",
          text:
            `A recovery by email was started. On ${new Date(link.readyAt).toUTCString()} ` +
            `it can set a new passcode and sign out every device.\n\n` +
            `If this wasn't you, unlock My creations with your passcode before then: ` +
            `that cancels it.\n\n${mail.siteOrigin()}/library\n`,
        });
      }
    }
    return { state: "waiting", readyAt: link.readyAt };
  });

/** After the wait: a new passcode and recovery key, every device signed out. */
export const finishEmailRecovery = createServerFn({ method: "POST" })
  .validator((input: { token: string }) => input)
  .handler(async ({ data }): Promise<RecoveredResult> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    await enforceLimit("recover", DB_LIMITS.recover, SLOW_DOWN);
    const { withTransaction } = await import("@/lib/db");
    const { completeEmailRecovery } = await email();
    const { passcodePepper } = await import("@/lib/secrets.server");
    const pepper = passcodePepper();
    const result = await withTransaction((tx) =>
      completeEmailRecovery(tx, String(data.token ?? ""), pepper, new Date()),
    );
    if (!result) throw new Error("This recovery link no longer works. Start a new recovery.");
    await (await events()).alertOwner(await db(), result.libraryId, "email_recovery_used");
    const { startSession } = await import("@/lib/session.server");
    return {
      username: result.username,
      passcode: result.passcode,
      recoveryKey: result.recoveryKey,
      expiresAt: startSession(result.libraryId, result.sessionVersion),
    };
  });
