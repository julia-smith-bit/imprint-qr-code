import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { issueRecoveryKey, type SqlTag } from "./account-security.ts";
import { confirmEmailVerification, startEmailVerification } from "./account-email.ts";
import { generatePasscode, normalizePasscode, passcodeHmac } from "./library.ts";
import {
  ClaimError,
  approveClaim,
  confirmClaimEmail,
  grantClaim,
  listClaims,
  markClaimPaid,
  ownClaim,
  rejectClaim,
  revokeClaim,
  startClaim,
  txtProves,
  verifiedOrgName,
  verifyClaimDns,
  withdrawClaim,
} from "./org-claims.ts";

const PEPPER = "p".repeat(40);
const KEYS = { pepper: PEPPER, encryptionKey: "e".repeat(40) };
const NOW = new Date("2026-11-03T12:00:00Z");
const ADMIN = "adminadminadmin1";
const ADOBE = "sp500:adbe";

function tag(run: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>): SqlTag {
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
    return (await run(text, values)).rows;
  }) as SqlTag;
}

/** A fresh database with every migration applied, as production has. */
async function database() {
  const db = new PGlite();
  const dir = new URL("../../netlify/database/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  }
  const sql = tag((text, values) => db.query(text, values));
  const transaction = <T>(fn: (tx: SqlTag) => Promise<T>) =>
    db.transaction((tx: Transaction) => fn(tag((text, values) => tx.query(text, values))));
  return { db, sql, transaction };
}

async function account(sql: SqlTag, id: string, username: string) {
  const passcode = normalizePasscode(generatePasscode());
  await sql`
    insert into libraries (id, code_hmac, username)
    values (${id}, ${await passcodeHmac(passcode, PEPPER)}, ${username})
  `;
  return id;
}

/** A request for @adobe, with its email code and DNS token. */
async function claimFor(sql: SqlTag, libraryId: string) {
  const started = await startClaim(
    sql,
    {
      libraryId,
      companyKey: ADOBE,
      handle: "adobe",
      requesterName: "Dana Lee",
      jobTitle: "Head of Brand",
      email: "dana@adobe.com",
    },
    KEYS,
    NOW,
  );
  const rows = await sql<{ dns_token: string }>`select dns_token from org_claims where id = ${started.claimId}`;
  return { ...started, token: rows[0]!.dns_token };
}

describe("username keys in the database", () => {
  it("make separators decoration: one person per name", async () => {
    const { db, sql } = await database();
    await account(sql, "aaaaaaaaaaaaaaaa", "john-doe");
    await assert.rejects(account(sql, "bbbbbbbbbbbbbbbb", "john_doe"));
    await assert.rejects(account(sql, "cccccccccccccccc", "johndoe"));
    await db.close();
  });

  it("allow hyphens and 30 characters, and keep junk out", async () => {
    const { db, sql } = await database();
    await account(sql, "aaaaaaaaaaaaaaaa", "atmos-energy");
    await account(sql, "bbbbbbbbbbbbbbbb", "a".repeat(30));
    await account(sql, "cccccccccccccccc", "3m");
    await assert.rejects(account(sql, "dddddddddddddddd", "a".repeat(31)));
    await assert.rejects(account(sql, "eeeeeeeeeeeeeeee", "julia--smith"));
    await assert.rejects(account(sql, "ffffffffffffffff", "julia-"));
    await assert.rejects(account(sql, "gggggggggggggggg", "x"));
    await db.close();
  });
});

describe("company name claims", () => {
  it("need a work email at the company's own domain", async () => {
    const { db, sql } = await database();
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const base = { libraryId: id, companyKey: ADOBE, handle: "adobe", requesterName: "Dana", jobTitle: "PR" };
    await assert.rejects(startClaim(sql, { ...base, email: "dana@gmail.com" }, KEYS, NOW), /personal address/);
    await assert.rejects(startClaim(sql, { ...base, email: "dana@adobe-brand.co" }, KEYS, NOW), /adobe\.com/);
    await assert.rejects(
      startClaim(sql, { ...base, handle: "microsoft", email: "dana@adobe.com" }, KEYS, NOW),
      /isn't reserved for this company/,
    );
    await startClaim(sql, { ...base, email: "dana@design.adobe.com" }, KEYS, NOW);
    await assert.rejects(startClaim(sql, { ...base, email: "dana@adobe.com" }, KEYS, NOW), /already have a request/);
    await db.close();
  });

  it("go from request to granted name, with every proof in place", async () => {
    const { db, sql, transaction } = await database();
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const claim = await claimFor(sql, id);

    const wrong = claim.code === "000000" ? "111111" : "000000";
    assert.equal(await confirmClaimEmail(sql, id, wrong, KEYS, NOW), "wrong");
    assert.equal(await confirmClaimEmail(sql, id, claim.code, KEYS, NOW), "verified");
    assert.equal(await verifyClaimDns(sql, id, async () => ['"other"'], NOW), false);
    assert.equal(
      await verifyClaimDns(sql, id, async () => [`"identicuz-verify=${claim.token}"`], NOW),
      true,
    );
    assert.equal((await ownClaim(sql, id, KEYS))?.dnsVerified, true);

    // Review, payment, then the account must be ready to hold a valuable name.
    await approveClaim(sql, claim.claimId, ADMIN, "Checked with Adobe press", NOW);
    await assert.rejects(grantClaim(sql, claim.claimId, ADMIN, KEYS, NOW), /once the fee is paid/);
    await assert.rejects(markClaimPaid(sql, claim.claimId, ADMIN, ""), /reference/);
    await markClaimPaid(sql, claim.claimId, ADMIN, "INV-0001");
    await assert.rejects(
      transaction((tx) => grantClaim(tx, claim.claimId, ADMIN, KEYS, NOW)),
      /recovery key and a confirmed security email/,
    );
    await issueRecoveryKey(sql, id, PEPPER);
    const started = await startEmailVerification(sql, id, "dana@adobe.com", KEYS, NOW);
    assert.ok(started.ok);
    if (started.ok) await confirmEmailVerification(sql, id, started.code, KEYS, NOW);

    const admin = await listClaims(sql, KEYS);
    assert.deepEqual(admin[0]?.ready, { recoveryKey: true, workEmail: true });
    assert.equal(admin[0]?.domainOnFile, true);

    await transaction((tx) => grantClaim(tx, claim.claimId, ADMIN, KEYS, NOW));
    const rows = await sql<{ username: string }>`select username from libraries where id = ${id}`;
    assert.equal(rows[0]?.username, "adobe");
    assert.equal(await verifiedOrgName(sql, id), "Adobe Inc.");
    const events = await sql<{ event: string }>`select event from username_events where library_id = ${id}`;
    assert.deepEqual(events.map((row) => row.event), ["renamed"]);

    // Withdrawn: the old username comes back and the badge goes.
    await transaction((tx) => revokeClaim(tx, claim.claimId, ADMIN, "Chargeback", NOW));
    const after = await sql<{ username: string }>`select username from libraries where id = ${id}`;
    assert.equal(after[0]?.username, "dana-lee");
    assert.equal(await verifiedOrgName(sql, id), null);
    await db.close();
  });

  it("can't be approved before both proofs are in", async () => {
    const { db, sql } = await database();
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const claim = await claimFor(sql, id);
    await assert.rejects(approveClaim(sql, claim.claimId, ADMIN, null, NOW), ClaimError);
    await rejectClaim(sql, claim.claimId, ADMIN, "We couldn't confirm this with Adobe.", NOW);
    assert.equal((await ownClaim(sql, id, KEYS))?.status, "rejected");
    // A closed request leaves room for a new one.
    await claimFor(sql, id);
    assert.equal(await withdrawClaim(sql, id), true);
    assert.equal(await ownClaim(sql, id, KEYS), null);
    await db.close();
  });

  it("refuse a handle another account already holds", async () => {
    const { db, sql } = await database();
    await account(sql, "bbbbbbbbbbbbbbbb", "adobe-inc");
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    await assert.rejects(
      startClaim(
        sql,
        {
          libraryId: id,
          companyKey: ADOBE,
          handle: "adobe_inc",
          requesterName: "Dana",
          jobTitle: "PR",
          email: "dana@adobe.com",
        },
        KEYS,
        NOW,
      ),
      /already belongs/,
    );
    await db.close();
  });

  it("read TXT answers that arrive quoted or split", () => {
    assert.equal(txtProves(['"identicuz-verify=abc"'], "abc"), true);
    assert.equal(txtProves(['"identicuz-verify=" "abc"'], "abc"), true);
    assert.equal(txtProves(['"identicuz-verify=abcd"'], "abc"), false);
  });
});
