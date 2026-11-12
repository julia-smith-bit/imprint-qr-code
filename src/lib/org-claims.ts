/**
 * A company claiming its protected name (plans/protected-names.md, phase C).
 * Written against a bare SQL tag, like account-email.ts, so tests run it on
 * PGLite. The server functions (org-claims.functions.ts) add sessions,
 * same-origin checks, rate limits, step-up and the admin allowlist.
 *
 * The steps: the requester names the company and handle and proves a work
 * email (a six-digit code) and the domain behind it (a DNS TXT record). An
 * admin reviews, the fee is paid, and the admin grants the name: the
 * account's username becomes the handle and its pages show a Verified badge.
 */
import {
  EMAIL_CODE_MS,
  EMAIL_CODE_TRIES,
  decryptEmail,
  encryptEmail,
  generateEmailCode,
  maskEmail,
  verifiedEmail,
  type EmailKeys,
} from "./account-email.ts";
import { recordEvent, usernameClaimable, type SqlTag } from "./account-security.ts";
import { pepperedHash } from "./library.ts";
import type { ProtectedCompany } from "./protected-names.data.ts";
import { companiesForHandle, protectedCompany } from "./protected-names.ts";
import { isStoredUsernameShape, usernameKey } from "./username.ts";

/** $10,000 per handle: high enough that impostors don't try. */
export const ORG_NAME_PRICE_CENTS = 1_000_000;
export const DNS_LABEL = "_identicuz-verify";
export const NAME_MAX = 100;

const EMAIL_PURPOSE = "org-claim-email";

/** Mailbox providers anyone can sign up to: never proof of working somewhere. */
const FREE_MAIL = new Set([
  "aol.com",
  "gmail.com",
  "gmx.com",
  "gmx.de",
  "googlemail.com",
  "hotmail.com",
  "icloud.com",
  "live.com",
  "mail.com",
  "mail.ru",
  "me.com",
  "msn.com",
  "outlook.com",
  "pm.me",
  "proton.me",
  "protonmail.com",
  "qq.com",
  "yahoo.com",
  "yandex.ru",
  "zoho.com",
]);

export type ClaimStatus =
  | "submitted"
  | "approved"
  | "paid"
  | "granted"
  | "rejected"
  | "withdrawn"
  | "revoked";

type ClaimRow = {
  id: string;
  library_id: string;
  company_key: string;
  company_name: string;
  handle: string;
  requester_name: string;
  job_title: string;
  email_enc: string;
  email_domain: string;
  email_verified_at: string | Date | null;
  dns_token: string;
  dns_verified_at: string | Date | null;
  status: ClaimStatus;
  reviewer_note: string | null;
  price_cents: number;
  payment_ref: string | null;
  previous_username: string | null;
  created_at: string | Date;
  decided_at: string | Date | null;
  granted_at: string | Date | null;
};

export class ClaimError extends Error {}

function base64url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

function iso(value: string | Date | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

function codeHmac(claimId: string, code: string, pepper: string): Promise<string> {
  return pepperedHash("identicuz-org-code", `${claimId}:${code}`, pepper);
}

export function emailDomain(email: string): string {
  return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}

/** Whether the domain is one the company is known to use (or a subdomain of one). */
export function isKnownDomain(domain: string, known: readonly string[]): boolean {
  return known.some((candidate) => domain === candidate || domain.endsWith(`.${candidate}`));
}

export function dnsRecordName(domain: string): string {
  return `${DNS_LABEL}.${domain}`;
}

export function dnsRecordValue(token: string): string {
  return `identicuz-verify=${token}`;
}

/** TXT answers arrive quoted and sometimes split into several strings. */
export function txtProves(records: readonly string[], token: string): boolean {
  const expected = dnsRecordValue(token);
  return records.some((record) => record.replace(/"/g, "").replace(/\s+/g, "") === expected);
}

function cleanText(value: unknown): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
}

async function logClaim(
  sql: SqlTag,
  claimId: string,
  actor: "requester" | "admin" | "system",
  event: string,
  detail: string | null = null,
  adminId: string | null = null,
): Promise<void> {
  await sql`
    insert into org_claim_events (claim_id, actor, admin_id, event, detail)
    values (${claimId}, ${actor}, ${adminId}, ${event}, ${detail})
  `;
}

async function newEmailCode(
  sql: SqlTag,
  libraryId: string,
  claimId: string,
  pepper: string,
  now: Date,
): Promise<string> {
  const code = generateEmailCode();
  await sql`delete from auth_challenges where library_id = ${libraryId} and purpose = ${EMAIL_PURPOSE}`;
  await sql`
    insert into auth_challenges (id, library_id, purpose, challenge, expires_at)
    values (
      ${base64url(crypto.getRandomValues(new Uint8Array(16)))},
      ${libraryId},
      ${EMAIL_PURPOSE},
      ${await codeHmac(claimId, code, pepper)},
      ${new Date(now.getTime() + EMAIL_CODE_MS).toISOString()}
    )
  `;
  return code;
}

// ---------- the requester

export type ClaimInput = {
  libraryId: string;
  companyKey: string;
  handle: string;
  requesterName: string;
  jobTitle: string;
  email: string;
};

/**
 * The company's own spelling of a requested handle ("adobe_inc" → "adobe-inc"),
 * or null when it isn't one of the company's handles. Compared by username key
 * only, never with protectedKey's digit folding: "ad0be" is a look-alike, not
 * a spelling, and a grant must give the company its real name.
 */
export function canonicalHandle(company: ProtectedCompany, requested: string): string | null {
  if (!isStoredUsernameShape(requested)) return null;
  const key = usernameKey(requested);
  return company.handles.find((handle) => usernameKey(handle) === key) ?? null;
}

/** Open a claim and return the code to email to the work address. */
export async function startClaim(
  sql: SqlTag,
  input: ClaimInput,
  keys: EmailKeys,
  now: Date,
): Promise<{ claimId: string; code: string }> {
  const company = protectedCompany(input.companyKey);
  const handle = company ? canonicalHandle(company, input.handle) : null;
  if (!company || !handle) {
    throw new ClaimError("That name isn't reserved for this company.");
  }
  const requesterName = cleanText(input.requesterName);
  const jobTitle = cleanText(input.jobTitle);
  if (!requesterName || !jobTitle) throw new ClaimError("Add your name and job title.");
  const domain = emailDomain(input.email);
  if (FREE_MAIL.has(domain)) {
    throw new ClaimError(`Use your work email at ${company.name}, not a personal address.`);
  }
  if (company.domains.length > 0 && !isKnownDomain(domain, company.domains)) {
    throw new ClaimError(`Use your work email at ${company.domains.join(" or ")}.`);
  }
  const held = await sql`
    select 1 from libraries
    where username_key = ${usernameKey(handle)} and id <> ${input.libraryId}
  `;
  if (held.length > 0) throw new ClaimError(`@${handle} already belongs to an account.`);

  // One open request per account. The partial unique index decides, so two
  // requests sent at once can't both open one, or fail with a raw error.
  const claimId = base64url(crypto.getRandomValues(new Uint8Array(12)));
  const inserted = await sql<{ id: string }>`
    insert into org_claims (
      id, library_id, company_key, company_name, handle, requester_name, job_title,
      email_enc, email_domain, dns_token, price_cents
    ) values (
      ${claimId}, ${input.libraryId}, ${company.key}, ${company.name}, ${handle},
      ${requesterName}, ${jobTitle}, ${await encryptEmail(input.email, keys.encryptionKey)},
      ${domain}, ${base64url(crypto.getRandomValues(new Uint8Array(18)))}, ${ORG_NAME_PRICE_CENTS}
    )
    on conflict (library_id) where status in ('submitted', 'approved', 'paid') do nothing
    returning id
  `;
  if (inserted.length === 0) throw new ClaimError("You already have a request open.");
  await logClaim(sql, claimId, "requester", "submitted", `@${handle}`);
  return { claimId, code: await newEmailCode(sql, input.libraryId, claimId, keys.pepper, now) };
}

async function openClaimRow(sql: SqlTag, libraryId: string): Promise<ClaimRow | null> {
  const rows = await sql<ClaimRow>`
    select * from org_claims
    where library_id = ${libraryId} and status in ('submitted', 'approved', 'paid')
  `;
  return rows[0] ?? null;
}

/** A new code for an unconfirmed work email, and where to send it. */
export async function resendClaimCode(
  sql: SqlTag,
  libraryId: string,
  keys: EmailKeys,
  now: Date,
): Promise<{ code: string; email: string } | null> {
  const claim = await openClaimRow(sql, libraryId);
  if (!claim || claim.email_verified_at) return null;
  const email = await decryptEmail(claim.email_enc, keys.encryptionKey);
  if (!email) return null;
  return { code: await newEmailCode(sql, libraryId, claim.id, keys.pepper, now), email };
}

/** Each try is counted before it's compared, so racing requests can't add tries. */
export async function confirmClaimEmail(
  sql: SqlTag,
  libraryId: string,
  code: string,
  keys: EmailKeys,
  now: Date,
): Promise<"verified" | "wrong" | "expired"> {
  const claim = await openClaimRow(sql, libraryId);
  if (!claim) return "expired";
  const rows = await sql<{ id: string; challenge: string }>`
    update auth_challenges set attempts = attempts + 1
    where library_id = ${libraryId} and purpose = ${EMAIL_PURPOSE}
      and expires_at > ${now.toISOString()} and attempts < ${EMAIL_CODE_TRIES}
    returning id, challenge
  `;
  const row = rows[0];
  if (!row) return "expired";
  const typed = String(code ?? "").replace(/\D/g, "").slice(0, 6);
  if ((await codeHmac(claim.id, typed, keys.pepper)) !== row.challenge) return "wrong";
  await sql`delete from auth_challenges where id = ${row.id}`;
  await sql`update org_claims set email_verified_at = ${now.toISOString()} where id = ${claim.id}`;
  await logClaim(sql, claim.id, "requester", "email_verified");
  return "verified";
}

/** Look up the TXT record and record the proof when it's there. */
export async function verifyClaimDns(
  sql: SqlTag,
  libraryId: string,
  resolveTxt: (name: string) => Promise<string[]>,
  now: Date,
): Promise<boolean> {
  const claim = await openClaimRow(sql, libraryId);
  if (!claim) return false;
  if (claim.dns_verified_at) return true;
  const records = await resolveTxt(dnsRecordName(claim.email_domain));
  if (!txtProves(records, claim.dns_token)) return false;
  await sql`update org_claims set dns_verified_at = ${now.toISOString()} where id = ${claim.id}`;
  await logClaim(sql, claim.id, "requester", "dns_verified", claim.email_domain);
  return true;
}

export async function withdrawClaim(sql: SqlTag, libraryId: string): Promise<boolean> {
  const rows = await sql<{ id: string }>`
    update org_claims set status = 'withdrawn', decided_at = now()
    where library_id = ${libraryId} and status in ('submitted', 'approved')
    returning id
  `;
  if (!rows[0]) return false;
  await sql`delete from auth_challenges where library_id = ${libraryId} and purpose = ${EMAIL_PURPOSE}`;
  await logClaim(sql, rows[0].id, "requester", "withdrawn");
  return true;
}

export type OwnClaim = {
  companyName: string;
  handle: string;
  status: ClaimStatus;
  email: string;
  emailVerified: boolean;
  dnsName: string;
  dnsValue: string;
  dnsVerified: boolean;
  priceCents: number;
  reviewerNote: string | null;
  createdAt: string;
};

/** The account's latest claim, for My creations. */
export async function ownClaim(
  sql: SqlTag,
  libraryId: string,
  keys: EmailKeys,
): Promise<OwnClaim | null> {
  const rows = await sql<ClaimRow>`
    select * from org_claims where library_id = ${libraryId}
    order by created_at desc limit 1
  `;
  const claim = rows[0];
  if (!claim || claim.status === "withdrawn") return null;
  const email = await decryptEmail(claim.email_enc, keys.encryptionKey);
  return {
    companyName: claim.company_name,
    handle: claim.handle,
    status: claim.status,
    email: email ? maskEmail(email) : "•••",
    emailVerified: claim.email_verified_at !== null,
    dnsName: dnsRecordName(claim.email_domain),
    dnsValue: dnsRecordValue(claim.dns_token),
    dnsVerified: claim.dns_verified_at !== null,
    priceCents: claim.price_cents,
    reviewerNote: claim.reviewer_note,
    createdAt: iso(claim.created_at)!,
  };
}

// ---------- the admin

export type AdminClaim = {
  id: string;
  companyKey: string;
  companyName: string;
  handle: string;
  /** Other companies the handle is reserved for too (a shared alias). */
  alsoReservedFor: string[];
  status: ClaimStatus;
  requesterName: string;
  jobTitle: string;
  email: string;
  domain: string;
  /** Whether the domain is one the data already lists for this company. */
  domainOnFile: boolean;
  emailVerified: boolean;
  dnsVerified: boolean;
  username: string | null;
  /** Ready for the grant: a recovery key, and a confirmed email at the domain. */
  ready: { recoveryKey: boolean; workEmail: boolean };
  priceCents: number;
  paymentRef: string | null;
  reviewerNote: string | null;
  createdAt: string;
  decidedAt: string | null;
};

function readyFrom(
  recoveryKey: boolean,
  securityEmail: string | null,
  domain: string,
): AdminClaim["ready"] {
  return {
    recoveryKey,
    workEmail: securityEmail !== null && emailDomain(securityEmail) === domain,
  };
}

async function readiness(
  sql: SqlTag,
  libraryId: string,
  domain: string,
  keys: EmailKeys,
): Promise<AdminClaim["ready"]> {
  const key = await sql`select 1 from recovery_keys where library_id = ${libraryId}`;
  return readyFrom(key.length > 0, await verifiedEmail(sql, libraryId, keys), domain);
}

type ListedClaimRow = ClaimRow & {
  username: string | null;
  has_recovery_key: boolean;
  /** The account's confirmed security email, encrypted (null: none). */
  security_email_enc: string | null;
};

/** One query for the whole list: readiness comes from joins, not a lookup per claim. */
export async function listClaims(sql: SqlTag, keys: EmailKeys): Promise<AdminClaim[]> {
  const rows = await sql<ListedClaimRow>`
    select c.*, l.username,
      (r.library_id is not null) as has_recovery_key,
      e.email_enc as security_email_enc
    from org_claims c
    join libraries l on l.id = c.library_id
    left join recovery_keys r on r.library_id = c.library_id
    left join account_emails e on e.library_id = c.library_id and e.verified_at is not null
    order by (c.status in ('submitted', 'approved', 'paid')) desc, c.created_at desc
    limit 200
  `;
  return Promise.all(rows.map((row) => listedClaim(row, keys)));
}

async function listedClaim(row: ListedClaimRow, keys: EmailKeys): Promise<AdminClaim> {
  const company = protectedCompany(row.company_key);
  const [email, securityEmail] = await Promise.all([
    decryptEmail(row.email_enc, keys.encryptionKey),
    row.security_email_enc ? decryptEmail(row.security_email_enc, keys.encryptionKey) : null,
  ]);
  return {
    id: row.id,
    companyKey: row.company_key,
    companyName: row.company_name,
    handle: row.handle,
    alsoReservedFor: companiesForHandle(row.handle)
      .filter((other) => other.key !== row.company_key)
      .map((other) => other.name),
    status: row.status,
    requesterName: row.requester_name,
    jobTitle: row.job_title,
    email: email ?? "(unreadable)",
    domain: row.email_domain,
    domainOnFile: isKnownDomain(row.email_domain, company?.domains ?? []),
    emailVerified: row.email_verified_at !== null,
    dnsVerified: row.dns_verified_at !== null,
    username: row.username,
    ready: readyFrom(row.has_recovery_key, securityEmail, row.email_domain),
    priceCents: row.price_cents,
    paymentRef: row.payment_ref,
    reviewerNote: row.reviewer_note,
    createdAt: iso(row.created_at)!,
    decidedAt: iso(row.decided_at),
  };
}

async function claimById(sql: SqlTag, claimId: string): Promise<ClaimRow> {
  const rows = await sql<ClaimRow>`select * from org_claims where id = ${claimId}`;
  if (!rows[0]) throw new ClaimError("No such request.");
  return rows[0];
}

function cleanNote(note: unknown): string | null {
  const text = String(note ?? "").trim().slice(0, 1000);
  return text || null;
}

/** Both proofs are in, and the admin confirmed the domain is the company's. */
export async function approveClaim(
  sql: SqlTag,
  claimId: string,
  adminId: string,
  note: unknown,
  now: Date,
): Promise<void> {
  const claim = await claimById(sql, claimId);
  if (claim.status !== "submitted") throw new ClaimError("Only a new request can be approved.");
  if (!claim.email_verified_at || !claim.dns_verified_at) {
    throw new ClaimError("Approve once both the work email and the DNS record are confirmed.");
  }
  await sql`
    update org_claims set status = 'approved', reviewer_note = ${cleanNote(note)},
      decided_at = ${now.toISOString()}
    where id = ${claimId}
  `;
  await logClaim(sql, claimId, "admin", "approved", cleanNote(note), adminId);
}

export async function rejectClaim(
  sql: SqlTag,
  claimId: string,
  adminId: string,
  note: unknown,
  now: Date,
): Promise<void> {
  const claim = await claimById(sql, claimId);
  if (!["submitted", "approved", "paid"].includes(claim.status)) {
    throw new ClaimError("This request is already closed.");
  }
  await sql`
    update org_claims set status = 'rejected', reviewer_note = ${cleanNote(note)},
      decided_at = ${now.toISOString()}
    where id = ${claimId}
  `;
  await logClaim(sql, claimId, "admin", "rejected", cleanNote(note), adminId);
}

/** The invoice was paid (Stripe later; for now the admin confirms it by hand). */
export async function markClaimPaid(
  sql: SqlTag,
  claimId: string,
  adminId: string,
  paymentRef: unknown,
): Promise<void> {
  const claim = await claimById(sql, claimId);
  if (claim.status !== "approved") throw new ClaimError("Only an approved request can be paid.");
  const ref = cleanNote(paymentRef);
  if (!ref) throw new ClaimError("Add the invoice or payment reference.");
  await sql`update org_claims set status = 'paid', payment_ref = ${ref} where id = ${claimId}`;
  await logClaim(sql, claimId, "admin", "paid", ref, adminId);
}

/** Give the account the company's handle. Run inside a transaction. */
export async function grantClaim(
  tx: SqlTag,
  claimId: string,
  adminId: string,
  keys: EmailKeys,
  now: Date,
): Promise<{ libraryId: string }> {
  const claim = await claimById(tx, claimId);
  if (claim.status !== "paid") throw new ClaimError("Grant the name once the fee is paid.");
  const ready = await readiness(tx, claim.library_id, claim.email_domain, keys);
  if (!ready.recoveryKey || !ready.workEmail) {
    throw new ClaimError(
      "The account needs a recovery key and a confirmed security email at " +
        `${claim.email_domain} before it can hold the name.`,
    );
  }
  const held = await tx`
    select 1 from libraries
    where username_key = ${usernameKey(claim.handle)} and id <> ${claim.library_id}
  `;
  if (held.length > 0) throw new ClaimError(`@${claim.handle} already belongs to another account.`);
  // The registry too (migration 0019): a held or reserved handle needs an
  // admin to free it first.
  if (!(await usernameClaimable(tx, claim.handle, claim.library_id))) {
    throw new ClaimError(`@${claim.handle} is held or reserved in the username registry.`);
  }
  const current = await tx<{ username: string | null }>`
    select username from libraries where id = ${claim.library_id} for update
  `;
  const previous = current[0]?.username ?? null;
  await tx`update libraries set username = ${claim.handle} where id = ${claim.library_id}`;
  await tx`
    insert into username_events (username, library_id, event, detail)
    values (${claim.handle}, ${claim.library_id}, 'renamed', ${`granted to ${claim.company_name}, was @${previous ?? "none"}`})
  `;
  await tx`
    insert into verified_orgs (library_id, company_key, company_name, handle, domain, verified_at)
    values (${claim.library_id}, ${claim.company_key}, ${claim.company_name}, ${claim.handle},
      ${claim.email_domain}, ${now.toISOString()})
    on conflict (library_id) do update set
      company_key = excluded.company_key, company_name = excluded.company_name,
      handle = excluded.handle, domain = excluded.domain,
      verified_at = excluded.verified_at, revoked_at = null
  `;
  await tx`
    update org_claims set status = 'granted', previous_username = ${previous},
      granted_at = ${now.toISOString()}
    where id = ${claimId}
  `;
  await logClaim(tx, claimId, "admin", "granted", `@${previous ?? "none"} → @${claim.handle}`, adminId);
  await recordEvent(tx, claim.library_id, "company_name_granted");
  return { libraryId: claim.library_id };
}

/**
 * Take a granted name back (a chargeback, a dispute, the company asking).
 * The handle is protected again and the account gets its old username back
 * when that's still free; otherwise it picks a new one in My creations.
 */
export async function revokeClaim(
  tx: SqlTag,
  claimId: string,
  adminId: string,
  note: unknown,
  now: Date,
): Promise<{ libraryId: string }> {
  const claim = await claimById(tx, claimId);
  if (claim.status !== "granted") throw new ClaimError("Only a granted name can be withdrawn.");
  let restored: string | null = null;
  if (claim.previous_username) {
    // The old name was held for this account when the grant renamed it, so it
    // comes back unless an admin has since given it away.
    const taken = await tx`
      select 1 from libraries
      where username_key = ${usernameKey(claim.previous_username)} and id <> ${claim.library_id}
    `;
    if (
      taken.length === 0 &&
      (await usernameClaimable(tx, claim.previous_username, claim.library_id))
    ) {
      restored = claim.previous_username;
    }
  }
  await tx`
    update libraries set username = ${restored}
    where id = ${claim.library_id} and username = ${claim.handle}
  `;
  await tx`
    insert into username_events (username, library_id, event, detail)
    values (${claim.handle}, ${claim.library_id}, 'renamed', ${`withdrawn, now @${restored ?? "none"}`})
  `;
  await tx`update verified_orgs set revoked_at = ${now.toISOString()} where library_id = ${claim.library_id}`;
  await tx`
    update org_claims set status = 'revoked', reviewer_note = ${cleanNote(note)},
      decided_at = ${now.toISOString()}
    where id = ${claimId}
  `;
  await logClaim(tx, claimId, "admin", "revoked", cleanNote(note), adminId);
  await recordEvent(tx, claim.library_id, "company_name_revoked");
  return { libraryId: claim.library_id };
}

/** The company name on an account's public pages, while it holds one. */
export async function verifiedOrgName(sql: SqlTag, libraryId: string): Promise<string | null> {
  const rows = await sql<{ company_name: string }>`
    select company_name from verified_orgs where library_id = ${libraryId} and revoked_at is null
  `;
  return rows[0]?.company_name ?? null;
}
