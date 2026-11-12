import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { issueRecoveryKey, type SqlTag } from "./account-security.ts";
import { confirmEmailVerification, startEmailVerification } from "./account-email.ts";
import { generatePasscode, normalizePasscode, passcodeHmac } from "./library.ts";
import { publicCreationRow } from "./public-creation.ts";
import { isStoredUsernameShape } from "./username.ts";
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

const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

/** Applies the migration files `pick` keeps, in order. */
async function migrate(db: PGlite, pick: (file: string) => boolean = () => true) {
  for (const file of (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort()) {
    if (pick(file)) await db.exec(await readFile(new URL(file, MIGRATIONS), "utf8"));
  }
}

/** A fresh database with every migration applied, as production has. */
async function database() {
  const db = new PGlite();
  await migrate(db);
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

  it("carry names made under the old shape through the new format", async () => {
    // Production already holds names 0005 allowed: trailing and doubled
    // underscores, and names that differ only by underscores.
    const db = new PGlite();
    await migrate(db, (file) => file < "0015");
    const legacy = [
      ["aaaaaaaaaaaaaaaa", "johndoe", "2026-10-14T00:00:00Z"],
      ["bbbbbbbbbbbbbbbb", "john_doe", "2026-10-15T00:00:00Z"],
      ["cccccccccccccccc", "abc_", "2026-10-15T00:00:00Z"],
      ["dddddddddddddddd", "abc", "2026-10-16T00:00:00Z"],
      ["eeeeeeeeeeeeeeee", "a__b", "2026-10-15T00:00:00Z"],
      ["ffffffffffffffff", "x__", "2026-10-15T00:00:00Z"],
      ["gggggggggggggggg", "julia_smith", "2026-10-15T00:00:00Z"],
    ];
    for (const [id, username, created] of legacy) {
      await db.query(
        "insert into libraries (id, code_hmac, username, created_at) values ($1, $2, $3, $4)",
        [id, `hmac-${id}`, username, created],
      );
    }
    await migrate(db, (file) => file >= "0015");

    const rows = await db.query<{ id: string; username: string }>(
      "select id, username from libraries order by id",
    );
    const names = Object.fromEntries(rows.rows.map((row) => [row.id, row.username]));
    assert.deepEqual(names, {
      aaaaaaaaaaaaaaaa: "johndoe", // the older of the two keeps the name
      bbbbbbbbbbbbbbbb: "john_doe_bbbbbb",
      cccccccccccccccc: "abc_cccccc", // "abc" was already someone's
      dddddddddddddddd: "abc",
      eeeeeeeeeeeeeeee: "a_b",
      ffffffffffffffff: "x_ffffff", // "x" alone is too short to keep
      gggggggggggggggg: "julia_smith", // valid names are left alone
    });
    for (const username of Object.values(names)) {
      assert.equal(isStoredUsernameShape(username), true, username);
    }
    const events = await db.query<{ library_id: string; detail: string }>(
      // 0015's renames (0019 adds an "assigned" row per name, tested elsewhere).
      "select library_id, detail from username_events where event = 'renamed' order by library_id",
    );
    assert.deepEqual(
      events.rows.map((row) => [row.library_id, row.detail]),
      [
        ["bbbbbbbbbbbbbbbb", "new username format, was @john_doe"],
        ["cccccccccccccccc", "new username format, was @abc_"],
        ["eeeeeeeeeeeeeeee", "new username format, was @a__b"],
        ["ffffffffffffffff", "new username format, was @x__"],
      ],
    );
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

    // Both kinds of public page carry the badge, read with the page in one query.
    for (const [page, kind] of [["linkspage0000001", "links"], ["contactpage00001", "contact"]]) {
      await sql`insert into creations (id, library_id, kind, data) values (${page}, ${id}, ${kind}, '{}')`;
    }
    let queries = 0;
    const counted = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries += 1;
      return sql(strings, ...values);
    }) as SqlTag;
    assert.equal((await publicCreationRow(counted, "linkspage0000001"))?.verified_org, "Adobe Inc.");
    assert.equal((await publicCreationRow(counted, "contactpage00001"))?.verified_org, "Adobe Inc.");
    assert.equal(queries, 2);

    // Withdrawn: the old username comes back and the badge goes.
    await transaction((tx) => revokeClaim(tx, claim.claimId, ADMIN, "Chargeback", NOW));
    const after = await sql<{ username: string }>`select username from libraries where id = ${id}`;
    assert.equal(after[0]?.username, "dana-lee");
    assert.equal(await verifiedOrgName(sql, id), null);
    assert.equal((await publicCreationRow(sql, "linkspage0000001"))?.verified_org, null);
    assert.equal((await publicCreationRow(sql, "contactpage00001"))?.verified_org, null);
    assert.equal(await publicCreationRow(sql, "missingpage00001"), null);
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

  it("store the company's own spelling of the handle, never a look-alike", async () => {
    const { db, sql } = await database();
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const base = {
      libraryId: id,
      companyKey: ADOBE,
      requesterName: "Dana",
      jobTitle: "PR",
      email: "dana@adobe.com",
    };
    for (const handle of ["--adobe--", "ad0be", "adobe-".padEnd(40, "x"), "adobe inc"]) {
      await assert.rejects(startClaim(sql, { ...base, handle }, KEYS, NOW), ClaimError, handle);
    }
    await startClaim(sql, { ...base, handle: "adobe_inc" }, KEYS, NOW);
    const rows = await sql<{ handle: string }>`select handle from org_claims where library_id = ${id}`;
    assert.equal(rows[0]?.handle, "adobe-inc");
    await db.close();
  });

  it("list every request for the admin in one query", async () => {
    const { db, sql } = await database();
    const ready = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const bare = await account(sql, "bbbbbbbbbbbbbbbb", "sam-roe");
    const other = await account(sql, "cccccccccccccccc", "kim-poe");
    await claimFor(sql, ready);
    await claimFor(sql, bare);
    await claimFor(sql, other);
    await issueRecoveryKey(sql, ready, PEPPER);
    const started = await startEmailVerification(sql, ready, "dana@adobe.com", KEYS, NOW);
    if (started.ok) await confirmEmailVerification(sql, ready, started.code, KEYS, NOW);
    // An address that isn't at the claim's domain doesn't count as the work email.
    const elsewhere = await startEmailVerification(sql, other, "kim@example.org", KEYS, NOW);
    if (elsewhere.ok) await confirmEmailVerification(sql, other, elsewhere.code, KEYS, NOW);

    let queries = 0;
    const counted = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
      queries += 1;
      return sql(strings, ...values);
    }) as SqlTag;
    const claims = await listClaims(counted, KEYS);
    assert.equal(queries, 1);
    const byUser = Object.fromEntries(claims.map((claim) => [claim.username, claim]));
    assert.deepEqual(byUser["dana-lee"]?.ready, { recoveryKey: true, workEmail: true });
    assert.deepEqual(byUser["sam-roe"]?.ready, { recoveryKey: false, workEmail: false });
    assert.deepEqual(byUser["kim-poe"]?.ready, { recoveryKey: false, workEmail: false });
    assert.equal(byUser["dana-lee"]?.email, "dana@adobe.com");
    await db.close();
  });

  it("open one request when two are sent at once", async () => {
    const { db, sql } = await database();
    const id = await account(sql, "aaaaaaaaaaaaaaaa", "dana-lee");
    const input = {
      libraryId: id,
      companyKey: ADOBE,
      handle: "adobe",
      requesterName: "Dana",
      jobTitle: "PR",
      email: "dana@adobe.com",
    };
    const results = await Promise.allSettled([
      startClaim(sql, input, KEYS, NOW),
      startClaim(sql, input, KEYS, NOW),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    const failed = results.find((result) => result.status === "rejected");
    assert.ok(failed && failed.reason instanceof ClaimError);
    assert.match(failed.reason.message, /already have a request/);
    const open = await sql`select 1 from org_claims where library_id = ${id}`;
    assert.equal(open.length, 1);
    await db.close();
  });

  it("read TXT answers that arrive quoted or split", () => {
    assert.equal(txtProves(['"identicuz-verify=abc"'], "abc"), true);
    assert.equal(txtProves(['"identicuz-verify=" "abc"'], "abc"), true);
    assert.equal(txtProves(['"identicuz-verify=abcd"'], "abc"), false);
  });
});
