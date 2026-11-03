/**
 * The optional, verified email (plans/account-security.md, phase C): security
 * alerts, plus a last-resort recovery that waits 72 hours so the owner can
 * cancel it. Written against a bare SQL tag, like account-security.ts.
 *
 * The address is stored encrypted (AES-256-GCM, `encryptionKey`) for sending,
 * and as a peppered HMAC for checking a typed address. Codes and link tokens
 * are stored only as HMACs.
 */
import { EMAIL_PATTERN } from "./addresses.ts";
import {
  resetAfterRecovery,
  type RecoveredLibrary,
  type SqlTag,
} from "./account-security.ts";
import { pepperedHash } from "./library.ts";
import { usernameKey } from "./username.ts";

export const EMAIL_MAX = 254;
export const EMAIL_CODE_MS = 15 * 60 * 1000;
export const EMAIL_CODE_TRIES = 5;
/** How long the emailed recovery link can be opened. */
export const RECOVERY_LINK_MS = 60 * 60 * 1000;
/** The wait between opening the link and the reset, so the owner can cancel. */
export const RECOVERY_WAIT_MS = 72 * 60 * 60 * 1000;
/** Once ready, how long the recovery can still be finished. */
export const RECOVERY_FINISH_MS = 7 * 24 * 60 * 60 * 1000;

const VERIFY_PURPOSE = "verify-email";

export type EmailKeys = { pepper: string; encryptionKey: string };

export function normalizeEmail(value: unknown): string {
  return String(value ?? "")
    .slice(0, EMAIL_MAX + 1)
    .trim()
    .toLowerCase();
}

export function isEmailShape(email: string): boolean {
  return email.length > 0 && email.length <= EMAIL_MAX && EMAIL_PATTERN.test(email);
}

/** `ab•••@example.com`: enough for the owner to recognise, no more. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email.slice(0, Math.min(2, at))}•••${email.slice(at)}`;
}

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  return new Uint8Array(Buffer.from(text, "base64url"));
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** `v1.<iv>.<ciphertext>`, both base64url. */
export async function encryptEmail(email: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await aesKey(secret),
    new TextEncoder().encode(email),
  );
  return `v1.${base64url(iv)}.${base64url(new Uint8Array(sealed))}`;
}

export async function decryptEmail(blob: string, secret: string): Promise<string | null> {
  const [version, iv, sealed] = blob.split(".");
  if (version !== "v1" || !iv || !sealed) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64url(iv) },
      await aesKey(secret),
      fromBase64url(sealed),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

export function emailHmac(email: string, pepper: string): Promise<string> {
  return pepperedHash("imprint-email", email, pepper);
}

/** Six digits, every value equally likely (rejection sampling). */
export function generateEmailCode(): string {
  const buffer = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0]! < limit) return String(buffer[0]! % 1_000_000).padStart(6, "0");
  }
}

/** A 256-bit link token. */
export function generateToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

function tokenHmac(token: string, pepper: string): Promise<string> {
  return pepperedHash("imprint-email-recovery", token.slice(0, 64), pepper);
}

function codeHmac(libraryId: string, code: string, pepper: string): Promise<string> {
  return pepperedHash("imprint-email-code", `${libraryId}:${code}`, pepper);
}

function at(now: Date, deltaMs: number): string {
  return new Date(now.getTime() + deltaMs).toISOString();
}

function iso(value: string | Date): string {
  return new Date(value).toISOString();
}

// ---------- the address

export type EmailStatus = { masked: string; verified: boolean } | null;

export async function emailStatus(
  sql: SqlTag,
  libraryId: string,
  keys: EmailKeys,
): Promise<EmailStatus> {
  const rows = await sql<{ email_enc: string; verified_at: string | Date | null }>`
    select email_enc, verified_at from account_emails where library_id = ${libraryId}
  `;
  const row = rows[0];
  if (!row) return null;
  const email = await decryptEmail(row.email_enc, keys.encryptionKey);
  return { masked: email ? maskEmail(email) : "•••", verified: row.verified_at !== null };
}

/** The verified address, for sending alerts. Null when none is set. */
export async function verifiedEmail(
  sql: SqlTag,
  libraryId: string,
  keys: EmailKeys,
): Promise<string | null> {
  const rows = await sql<{ email_enc: string }>`
    select email_enc from account_emails
    where library_id = ${libraryId} and verified_at is not null
  `;
  return rows[0] ? decryptEmail(rows[0].email_enc, keys.encryptionKey) : null;
}

/**
 * Store the address unverified and return a confirmation code to email to it.
 * A verified address must be removed first, so it can't be swapped in one
 * step by someone holding only a session and the passcode.
 */
export async function startEmailVerification(
  sql: SqlTag,
  libraryId: string,
  email: string,
  keys: EmailKeys,
  now: Date,
): Promise<{ ok: true; code: string } | { ok: false; reason: "has-verified" }> {
  const existing = await sql<{ verified_at: string | Date | null }>`
    select verified_at from account_emails where library_id = ${libraryId}
  `;
  if (existing[0]?.verified_at) return { ok: false, reason: "has-verified" };
  await sql`
    insert into account_emails (library_id, email_hmac, email_enc)
    values (
      ${libraryId},
      ${await emailHmac(email, keys.pepper)},
      ${await encryptEmail(email, keys.encryptionKey)}
    )
    on conflict (library_id) do update
      set email_hmac = excluded.email_hmac, email_enc = excluded.email_enc,
          verified_at = null, created_at = now()
  `;
  const code = generateEmailCode();
  await sql`
    delete from auth_challenges where library_id = ${libraryId} and purpose = ${VERIFY_PURPOSE}
  `;
  await sql`
    insert into auth_challenges (id, library_id, purpose, challenge, expires_at)
    values (
      ${base64url(crypto.getRandomValues(new Uint8Array(16)))},
      ${libraryId},
      ${VERIFY_PURPOSE},
      ${await codeHmac(libraryId, code, keys.pepper)},
      ${at(now, EMAIL_CODE_MS)}
    )
  `;
  return { ok: true, code };
}

export type VerifyResult = "verified" | "wrong" | "expired";

/** Each try is counted before it's compared, so racing requests can't add tries. */
export async function confirmEmailVerification(
  sql: SqlTag,
  libraryId: string,
  code: string,
  keys: EmailKeys,
  now: Date,
): Promise<VerifyResult> {
  const rows = await sql<{ id: string; challenge: string }>`
    update auth_challenges set attempts = attempts + 1
    where library_id = ${libraryId} and purpose = ${VERIFY_PURPOSE}
      and expires_at > ${now.toISOString()} and attempts < ${EMAIL_CODE_TRIES}
    returning id, challenge
  `;
  const row = rows[0];
  if (!row) return "expired";
  const typed = String(code ?? "").replace(/\D/g, "").slice(0, 6);
  if ((await codeHmac(libraryId, typed, keys.pepper)) !== row.challenge) return "wrong";
  await sql`delete from auth_challenges where id = ${row.id}`;
  const verified = await sql`
    update account_emails set verified_at = ${now.toISOString()}
    where library_id = ${libraryId}
    returning library_id
  `;
  return verified.length > 0 ? "verified" : "expired";
}

/** Remove the address and anything in flight that depends on it. */
export async function removeEmail(sql: SqlTag, libraryId: string): Promise<boolean> {
  await sql`
    delete from auth_challenges where library_id = ${libraryId} and purpose = ${VERIFY_PURPOSE}
  `;
  await sql`delete from email_recoveries where library_id = ${libraryId}`;
  const rows = await sql`
    delete from account_emails where library_id = ${libraryId} returning library_id
  `;
  return rows.length > 0;
}

// ---------- last-resort recovery

/**
 * Start a recovery when the username has this verified address. Returns the
 * link token and address to email, or null; the caller answers the same
 * either way, so nobody can probe which accounts have which address.
 * A recovery already counting down keeps its time; only the link is new.
 */
export async function requestEmailRecovery(
  sql: SqlTag,
  input: { username: string; email: string },
  keys: EmailKeys,
  now: Date,
): Promise<{ libraryId: string; token: string; email: string } | null> {
  const rows = await sql<{ library_id: string; email_hmac: string; email_enc: string }>`
    select e.library_id, e.email_hmac, e.email_enc
    from account_emails e join libraries l on l.id = e.library_id
    where l.username_key = ${usernameKey(input.username)} and e.verified_at is not null
  `;
  const row = rows[0];
  if (!row || row.email_hmac !== (await emailHmac(input.email, keys.pepper))) return null;
  const email = await decryptEmail(row.email_enc, keys.encryptionKey);
  if (!email) return null;
  const token = generateToken();
  const hmac = await tokenHmac(token, keys.pepper);
  await sql`
    insert into email_recoveries (library_id, token_hmac, requested_at, expires_at)
    values (${row.library_id}, ${hmac}, ${now.toISOString()}, ${at(now, RECOVERY_LINK_MS)})
    on conflict (library_id) do update set
      token_hmac = excluded.token_hmac,
      requested_at = case when email_recoveries.ready_at is null
        then excluded.requested_at else email_recoveries.requested_at end,
      expires_at = case when email_recoveries.ready_at is null
        then excluded.expires_at else email_recoveries.expires_at end
  `;
  return { libraryId: row.library_id, token, email };
}

export type RecoveryLinkState =
  | { state: "invalid" }
  | { state: "waiting"; readyAt: string; libraryId: string; justScheduled: boolean }
  | { state: "ready"; libraryId: string };

/** Opening the link starts the 72-hour wait; opening it again reports where it is. */
export async function openEmailRecovery(
  sql: SqlTag,
  token: string,
  keys: EmailKeys,
  now: Date,
): Promise<RecoveryLinkState> {
  const hmac = await tokenHmac(token, keys.pepper);
  const scheduled = await sql<{ library_id: string; ready_at: string | Date }>`
    update email_recoveries
    set ready_at = ${at(now, RECOVERY_WAIT_MS)},
        expires_at = ${at(now, RECOVERY_WAIT_MS + RECOVERY_FINISH_MS)}
    where token_hmac = ${hmac} and ready_at is null and expires_at > ${now.toISOString()}
    returning library_id, ready_at
  `;
  if (scheduled[0]) {
    return {
      state: "waiting",
      readyAt: iso(scheduled[0].ready_at),
      libraryId: scheduled[0].library_id,
      justScheduled: true,
    };
  }
  const rows = await sql<{ library_id: string; ready_at: string | Date | null }>`
    select library_id, ready_at from email_recoveries
    where token_hmac = ${hmac} and expires_at > ${now.toISOString()}
  `;
  const row = rows[0];
  if (!row?.ready_at) return { state: "invalid" };
  if (new Date(row.ready_at) > now) {
    return {
      state: "waiting",
      readyAt: iso(row.ready_at),
      libraryId: row.library_id,
      justScheduled: false,
    };
  }
  return { state: "ready", libraryId: row.library_id };
}

/** Finish a recovery whose wait is over. Run inside a transaction. */
export async function completeEmailRecovery(
  tx: SqlTag,
  token: string,
  pepper: string,
  now: Date,
): Promise<RecoveredLibrary | null> {
  const hmac = await tokenHmac(token, pepper);
  const rows = await tx<{ library_id: string }>`
    delete from email_recoveries
    where token_hmac = ${hmac} and ready_at <= ${now.toISOString()}
      and expires_at > ${now.toISOString()}
    returning library_id
  `;
  const libraryId = rows[0]?.library_id;
  if (!libraryId) return null;
  return resetAfterRecovery(tx, libraryId, pepper, "email_recovery_used", now);
}

export async function cancelEmailRecovery(sql: SqlTag, libraryId: string): Promise<boolean> {
  const rows = await sql`
    delete from email_recoveries where library_id = ${libraryId} returning library_id
  `;
  return rows.length > 0;
}

/** A recovery whose link was opened and is counting down, for the owner to see. */
export async function pendingEmailRecovery(
  sql: SqlTag,
  libraryId: string,
  now: Date,
): Promise<{ readyAt: string } | null> {
  const rows = await sql<{ ready_at: string | Date }>`
    select ready_at from email_recoveries
    where library_id = ${libraryId} and ready_at is not null
      and expires_at > ${now.toISOString()}
  `;
  return rows[0] ? { readyAt: iso(rows[0].ready_at) } : null;
}
