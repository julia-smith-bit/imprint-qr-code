import { createServerFn } from "@tanstack/react-start";
import type { StepUpInput } from "@/lib/account.functions";
import type { AdminClaim, OwnClaim } from "@/lib/org-claims";
import { DB_LIMITS } from "@/lib/rate-limit";
import { isStoredUsernameShape, normalizeUsername } from "@/lib/username";

/**
 * A company claiming its protected name (plans/protected-names.md, phase C):
 * the requester's steps in My creations, and the admin's review on /admin.
 */

// ---------- shared server helpers (dynamic imports keep them out of the client)

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function guard() {
  return import("@/lib/guard.server");
}

async function claims() {
  return import("@/lib/org-claims");
}

async function keys() {
  return (await import("@/lib/secrets.server")).emailKeys();
}

const LOCKED = "Unlock My creations with your passcode first.";
const SLOW_DOWN = "Too many tries. Wait a while and try again.";
const UNAVAILABLE = "Company name requests open once email is set up.";
const NOT_FOUND = "Not found.";

/** ClaimError messages are written for people; anything else stays generic. */
async function friendly<T>(work: () => Promise<T>): Promise<T> {
  const { ClaimError } = await claims();
  try {
    return await work();
  } catch (error) {
    if (error instanceof ClaimError) throw new Error(error.message);
    throw error;
  }
}

/** The signed-in library, with a username and not frozen by a recent recovery. */
async function owner() {
  // Every caller changes something, so read-only accounts are refused here.
  const { requireActiveSession } = await import("@/lib/session.server");
  const current = await requireActiveSession(LOCKED);
  if (!current.username) throw new Error("Choose a username first.");
  const { isFrozen } = await import("@/lib/account-security");
  if (await isFrozen(await db(), current.libraryId, new Date())) {
    throw new Error("Your account was just recovered, so requests are paused for 72 hours.");
  }
  return { libraryId: current.libraryId, username: current.username };
}

async function requireMail() {
  const mail = await import("@/lib/mail.server");
  if (!mail.emailFeaturesEnabled()) throw new Error(UNAVAILABLE);
  return mail;
}

function formatPrice(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US")}`;
}

async function sendClaimCode(to: string, code: string, companyName: string) {
  const mail = await requireMail();
  const sent = await mail.sendMail({
    to,
    subject: `${code} confirms your request for ${companyName}'s name on Identicuz`,
    text:
      `Enter ${code} in My creations to confirm that you work at ${companyName.replace(/\.$/, "")}. ` +
      `The code works for 15 minutes.\n\n` +
      `If you didn't ask for this, ignore this email: nothing happens without the code.\n`,
  });
  if (!sent) throw new Error("Could not send the code. Try again in a moment.");
}

// ---------- the requester

export type ProtectedHandleInfo = {
  handle: string;
  companies: { key: string; name: string }[];
};

/** Which companies a handle is reserved for, so the form can name them. */
export const lookupProtectedHandle = createServerFn({ method: "GET" })
  .validator((input: { handle: string }) => input)
  .handler(async ({ data }): Promise<ProtectedHandleInfo> => {
    const handle = normalizeUsername(String(data.handle ?? "").slice(0, 64));
    if (!isStoredUsernameShape(handle)) return { handle, companies: [] };
    const { enforceLimit } = await guard();
    await enforceLimit("check-username", DB_LIMITS.checkUsername, SLOW_DOWN);
    const { companiesForHandle } = await import("@/lib/protected-names");
    return {
      handle,
      companies: companiesForHandle(handle).map(({ key, name }) => ({ key, name })),
    };
  });

export type OwnClaimState = {
  /** Whether requests can be made here (production needs email set up). */
  available: boolean;
  priceLabel: string;
  claim: OwnClaim | null;
};

export const getOwnClaim = createServerFn({ method: "GET" }).handler(
  async (): Promise<OwnClaimState> => {
    const { getSession } = await import("@/lib/session.server");
    const current = await getSession();
    if (!current) throw new Error(LOCKED);
    const { emailFeaturesEnabled } = await import("@/lib/mail.server");
    const { ORG_NAME_PRICE_CENTS, ownClaim } = await claims();
    return {
      available: emailFeaturesEnabled(),
      priceLabel: formatPrice(ORG_NAME_PRICE_CENTS),
      claim: emailFeaturesEnabled() ? await ownClaim(await db(), current.libraryId, await keys()) : null,
    };
  },
);

export type StartClaimInput = {
  handle: string;
  companyKey: string;
  requesterName: string;
  jobTitle: string;
  email: string;
};

export const startOrgClaim = createServerFn({ method: "POST" })
  .validator((input: StartClaimInput) => input)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    const handle = normalizeUsername(String(data.handle ?? "").slice(0, 64));
    if (!isStoredUsernameShape(handle)) throw new Error("That name isn't reserved for this company.");
    const { isEmailShape, normalizeEmail } = await import("@/lib/account-email");
    const email = normalizeEmail(data.email);
    if (!isEmailShape(email)) throw new Error("Enter your work email, like name@company.com.");
    await enforceLimit("org-claim", DB_LIMITS.orgClaim, SLOW_DOWN, libraryId);
    const { startClaim } = await claims();
    const started = await friendly(async () =>
      startClaim(
        await db(),
        {
          libraryId,
          companyKey: String(data.companyKey ?? ""),
          handle,
          requesterName: String(data.requesterName ?? ""),
          jobTitle: String(data.jobTitle ?? ""),
          email,
        },
        await keys(),
        new Date(),
      ),
    );
    const { protectedCompany } = await import("@/lib/protected-names");
    await sendClaimCode(email, started.code, protectedCompany(data.companyKey)?.name ?? "your company");
    return { ok: true };
  });

export const resendOrgClaimCode = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: true }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    await enforceLimit("email-code", DB_LIMITS.emailCode, SLOW_DOWN, libraryId);
    const sql = await db();
    const { ownClaim, resendClaimCode } = await claims();
    const resent = await resendClaimCode(sql, libraryId, await keys(), new Date());
    if (!resent) throw new Error("There's no email waiting to be confirmed.");
    const claim = await ownClaim(sql, libraryId, await keys());
    await sendClaimCode(resent.email, resent.code, claim?.companyName ?? "your company");
    return { ok: true };
  },
);

export const confirmOrgClaimEmail = createServerFn({ method: "POST" })
  .validator((input: { code: string }) => input)
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    await enforceLimit("email-verify", DB_LIMITS.emailVerify, SLOW_DOWN, libraryId);
    const { confirmClaimEmail } = await claims();
    const result = await confirmClaimEmail(await db(), libraryId, data.code, await keys(), new Date());
    if (result === "wrong") throw new Error("That code isn't right. Check the email and try again.");
    if (result === "expired") throw new Error("That code expired. Send a new one.");
    return { ok: true };
  });

export const checkOrgClaimDns = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ verified: boolean }> => {
    const { assertSameOrigin, enforceLimit } = await guard();
    assertSameOrigin();
    await requireMail();
    const { libraryId } = await owner();
    await enforceLimit("org-claim-dns", DB_LIMITS.orgClaimDns, SLOW_DOWN, libraryId);
    const sql = await db();
    const { ownClaim, verifyClaimDns } = await claims();
    const { devDnsAccept, resolveTxt } = await import("@/lib/dns.server");
    const claim = await ownClaim(sql, libraryId, await keys());
    // Local dev can pass the check without a real domain (DEV_DNS_ACCEPT=1).
    const resolve = devDnsAccept() && claim ? async () => [claim.dnsValue] : resolveTxt;
    return { verified: await verifyClaimDns(sql, libraryId, resolve, new Date()) };
  },
);

export const withdrawOrgClaim = createServerFn({ method: "POST" }).handler(
  async (): Promise<{ ok: true }> => {
    const { assertSameOrigin } = await guard();
    assertSameOrigin();
    const { libraryId } = await owner();
    const { withdrawClaim } = await claims();
    if (!(await withdrawClaim(await db(), libraryId))) {
      throw new Error("This request can't be withdrawn now. Contact support.");
    }
    return { ok: true };
  },
);

// ---------- the admin

/** The signed-in admin's library id. Everyone else gets "not found". */
async function admin(): Promise<string> {
  const { getSession } = await import("@/lib/session.server");
  const current = await getSession();
  const { isAdmin } = await import("@/lib/admin.server");
  if (!current || !isAdmin(current.libraryId)) throw new Error(NOT_FOUND);
  return current.libraryId;
}

/** Null for anyone who isn't an admin, so the page can answer 404. */
export const getAdminClaims = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminClaim[] | null> => {
    try {
      await admin();
    } catch {
      return null;
    }
    const { listClaims } = await claims();
    return listClaims(await db(), await keys());
  },
);

export type AdminClaimAction = "approve" | "reject" | "paid" | "grant" | "revoke";

export const adminClaimAction = createServerFn({ method: "POST" })
  .validator(
    (input: StepUpInput & { claimId: string; action: AdminClaimAction; note?: string }) => input,
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const { assertSameOrigin } = await guard();
    assertSameOrigin();
    const adminId = await admin();
    const { requireStepUp } = await import("@/lib/step-up.server");
    await requireStepUp(adminId, data.proof);
    const { approveClaim, grantClaim, markClaimPaid, rejectClaim, revokeClaim } = await claims();
    const sql = await db();
    const now = new Date();
    const claimId = String(data.claimId ?? "");
    const { withTransaction } = await import("@/lib/db");
    const { alertOwner } = await import("@/lib/security-events.server");
    await friendly(async () => {
      switch (data.action) {
        case "approve":
          return approveClaim(sql, claimId, adminId, data.note, now);
        case "reject":
          return rejectClaim(sql, claimId, adminId, data.note, now);
        case "paid":
          return markClaimPaid(sql, claimId, adminId, data.note);
        case "grant": {
          const emailKeys = await keys();
          const { libraryId } = await withTransaction((tx) =>
            grantClaim(tx, claimId, adminId, emailKeys, now),
          );
          return alertOwner(sql, libraryId, "company_name_granted");
        }
        case "revoke": {
          const { libraryId } = await withTransaction((tx) =>
            revokeClaim(tx, claimId, adminId, data.note, now),
          );
          return alertOwner(sql, libraryId, "company_name_revoked");
        }
        default:
          throw new Error("Unknown action.");
      }
    });
    return { ok: true };
  });
