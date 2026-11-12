/**
 * Migration 0019 (plans/TASKS.md session 3): the username registry, its claim
 * rule, account states and every public read going through library_access.
 * Runs on PGLite with every migration applied, as production has.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { canWrite, getAccess, readOnlyMessage, servesImages } from "./account-access.ts";
import {
  claimFirstUsername,
  insertAccount,
  usernameClaimable,
  type SqlTag,
} from "./account-security.ts";
import { generatePasscode } from "./library.ts";
import {
  publicContactData,
  publicCreationRow,
  publicEventPage,
  servableImage,
} from "./public-creation.ts";

const PEPPER = "p".repeat(40);
const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

function tag(run: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>): SqlTag {
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
    return (await run(text, values)).rows;
  }) as SqlTag;
}

async function migrate(db: PGlite, pick: (file: string) => boolean = () => true) {
  for (const file of (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort()) {
    if (pick(file)) await db.exec(await readFile(new URL(file, MIGRATIONS), "utf8"));
  }
}

async function database() {
  const db = new PGlite();
  await migrate(db);
  const sql = tag((text, values) => db.query(text, values));
  const transaction = <T>(fn: (tx: SqlTag) => Promise<T>) =>
    db.transaction((tx: Transaction) => fn(tag((text, values) => tx.query(text, values))));
  return { db, sql, transaction };
}

/** An account as createAccount makes it. */
async function signUp(
  transaction: <T>(fn: (tx: SqlTag) => Promise<T>) => Promise<T>,
  libraryId: string,
  username: string,
) {
  return transaction((tx) =>
    insertAccount(tx, { libraryId, username, passcode: generatePasscode() }, PEPPER),
  );
}

async function registry(sql: SqlTag, key: string) {
  const rows = await sql<{
    username: string;
    status: string;
    library_id: string | null;
    previous_library_id: string | null;
    had_previous_owner: boolean;
    owner_since: Date | null;
  }>`select username, status, library_id, previous_library_id, had_previous_owner, owner_since
     from usernames where key = ${key}`;
  return rows[0] ?? null;
}

/** What the erase job will do first (session 6): let the name go, held for good. */
async function eraseAccount(sql: SqlTag, libraryId: string) {
  await sql`
    update usernames set status = 'held', library_id = null, previous_library_id = null,
      reason = 'deleted', available_at = now() + interval '90 days'
    where library_id = ${libraryId}
  `;
  await sql`delete from libraries where id = ${libraryId}`;
}

async function page(sql: SqlTag, id: string, libraryId: string, kind: "links" | "contact") {
  const data = kind === "links" ? '{"links":[]}' : '{"name":"Ana"}';
  await sql`
    insert into creations (id, library_id, kind, title, data)
    values (${id}, ${libraryId}, ${kind}, 'Page', ${data})
  `;
}

describe("migration 0019 on existing data", () => {
  it("records every name in use as owned, with its history, and clears rate limits", async () => {
    const db = new PGlite();
    await migrate(db, (file) => file < "0019");
    for (const [id, username, created] of [
      ["aaaaaaaaaaaaaaaa", "john-doe", "2026-10-14T00:00:00Z"],
      ["bbbbbbbbbbbbbbbb", "imprint", "2026-10-15T00:00:00Z"],
      ["cccccccccccccccc", null, "2026-10-16T00:00:00Z"],
    ] as const) {
      await db.query(
        "insert into libraries (id, code_hmac, username, created_at) values ($1, $2, $3, $4)",
        [id, `hmac-${id}`, username, created],
      );
    }
    await db.query(
      "insert into rate_limits (key, window_start, count) values ('unlock:203.0.113.7', 0, 1)",
    );
    await migrate(db, (file) => file >= "0019");
    const sql = tag((text, values) => db.query(text, values));

    const john = await registry(sql, "johndoe");
    assert.equal(john?.status, "owned");
    assert.equal(john?.username, "john-doe");
    assert.equal(john?.library_id, "aaaaaaaaaaaaaaaa");
    assert.equal(john?.owner_since?.toISOString(), "2026-10-14T00:00:00.000Z");
    // A brand name someone already owned stays theirs.
    assert.equal((await registry(sql, "imprint"))?.status, "owned");
    assert.equal((await registry(sql, "identicuzofficial"))?.status, "reserved");
    assert.equal((await registry(sql, "gnarkly"))?.status, "reserved");

    const events = await sql<{ library_id: string; event: string }>`
      select library_id, event from username_events order by library_id
    `;
    assert.deepEqual(
      events.map((row) => [row.library_id, row.event]),
      [
        ["aaaaaaaaaaaaaaaa", "assigned"],
        ["bbbbbbbbbbbbbbbb", "assigned"],
      ],
    );
    assert.equal((await sql`select 1 from rate_limits`).length, 0);
    // Existing accounts are active and live.
    assert.deepEqual(await getAccess(sql, "cccccccccccccccc"), { state: "active", live: true });
    await db.close();
  });
});

describe("the username registry", () => {
  it("gives a new account its name, with an assigned event", async () => {
    const { db, sql, transaction } = await database();
    assert.ok(await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee"));
    const row = await registry(sql, "analee");
    assert.equal(row?.status, "owned");
    assert.equal(row?.library_id, "aaaaaaaaaaaaaaaa");
    assert.equal(row?.had_previous_owner, false);
    const events = await sql<{ event: string }>`
      select event from username_events where library_id = 'aaaaaaaaaaaaaaaa'
    `;
    assert.deepEqual(
      events.map((e) => e.event),
      ["assigned"],
    );
    await db.close();
  });

  it("treats owned, held and reserved names as taken, by key", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    assert.equal(await usernameClaimable(sql, "ana_lee", null), false);
    assert.equal(await usernameClaimable(sql, "identicuzz", null), false); // reserved
    assert.equal(await usernameClaimable(sql, "someone-new", null), true);
    // Sign-up answers "taken" (null), and leaves nothing behind.
    assert.equal(await signUp(transaction, "bbbbbbbbbbbbbbbb", "identicuzz"), null);
    assert.equal((await sql`select 1 from libraries where id = 'bbbbbbbbbbbbbbbb'`).length, 0);
    await db.close();
  });

  it("refuses a held or reserved name in SQL too, whatever the app checked", async () => {
    const { db, sql } = await database();
    await assert.rejects(
      sql`insert into libraries (id, code_hmac, username) values ('aaaaaaaaaaaaaaaa', 'h1', 'lyynki')`,
      /not available/,
    );
    await db.close();
  });

  it("won't let an account be deleted while it still owns a name", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await assert.rejects(sql`delete from libraries where id = 'aaaaaaaaaaaaaaaa'`);
    await db.close();
  });

  it("holds an erased account's name for good: nobody can take it (D5)", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await eraseAccount(sql, "aaaaaaaaaaaaaaaa");
    const row = await registry(sql, "analee");
    assert.equal(row?.status, "held");
    assert.equal(row?.library_id, null);
    assert.equal(await signUp(transaction, "bbbbbbbbbbbbbbbb", "ana-lee"), null);
    assert.equal(await signUp(transaction, "cccccccccccccccc", "analee"), null);
    await db.close();
  });

  it("lets a name freed on purpose go to someone new, flagged as a new owner", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await sql`
      update usernames set status = 'held', library_id = null,
        previous_library_id = 'aaaaaaaaaaaaaaaa'
      where key = 'analee'
    `;
    await sql`update libraries set username = null where id = 'aaaaaaaaaaaaaaaa'`;
    await sql`update usernames set status = 'available' where key = 'analee'`;
    assert.ok(await signUp(transaction, "bbbbbbbbbbbbbbbb", "ana_lee"));
    const row = await registry(sql, "analee");
    assert.equal(row?.library_id, "bbbbbbbbbbbbbbbb");
    assert.equal(row?.username, "ana_lee");
    assert.equal(row?.had_previous_owner, true);
    await db.close();
  });

  it("holds a renamed account's old name for that account only, so a withdrawal gives it back", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "dana-lee");
    const before = (await registry(sql, "danalee"))?.owner_since;
    // A company grant renames the account (org-claims.ts grantClaim).
    await sql`update libraries set username = 'adobe' where id = 'aaaaaaaaaaaaaaaa'`;
    const old = await registry(sql, "danalee");
    assert.equal(old?.status, "held");
    assert.equal(old?.previous_library_id, "aaaaaaaaaaaaaaaa");
    assert.equal((await registry(sql, "adobe"))?.library_id, "aaaaaaaaaaaaaaaa");
    // Nobody else can take the old name meanwhile...
    assert.equal(await signUp(transaction, "bbbbbbbbbbbbbbbb", "dana-lee"), null);
    // ...but the withdrawal (revokeClaim) gives it back, with its first date.
    assert.equal(await usernameClaimable(sql, "dana-lee", "aaaaaaaaaaaaaaaa"), true);
    await sql`update libraries set username = 'dana-lee' where id = 'aaaaaaaaaaaaaaaa'`;
    const back = await registry(sql, "danalee");
    assert.equal(back?.status, "owned");
    assert.equal(back?.had_previous_owner, false);
    assert.equal(back?.owner_since?.toISOString(), before?.toISOString());
    assert.equal((await registry(sql, "adobe"))?.status, "held");
    await db.close();
  });

  it("gives a library made before usernames its first name, once", async () => {
    const { db, sql, transaction } = await database();
    await sql`insert into libraries (id, code_hmac) values ('aaaaaaaaaaaaaaaa', 'h1')`;
    await signUp(transaction, "bbbbbbbbbbbbbbbb", "taken-name");
    assert.equal(
      await transaction((tx) => claimFirstUsername(tx, "aaaaaaaaaaaaaaaa", "taken_name")),
      "taken",
    );
    assert.equal(
      await transaction((tx) => claimFirstUsername(tx, "aaaaaaaaaaaaaaaa", "imprint")),
      "taken",
    );
    assert.equal(
      await transaction((tx) => claimFirstUsername(tx, "aaaaaaaaaaaaaaaa", "first-name")),
      "set",
    );
    assert.equal(
      await transaction((tx) => claimFirstUsername(tx, "aaaaaaaaaaaaaaaa", "second-name")),
      "already",
    );
    assert.equal((await registry(sql, "firstname"))?.library_id, "aaaaaaaaaaaaaaaa");
    const events = await sql<{ username: string }>`
      select username from username_events where library_id = 'aaaaaaaaaaaaaaaa'
    `;
    assert.deepEqual(
      events.map((e) => e.username),
      ["first-name"],
    );
    await db.close();
  });
});

describe("account states", () => {
  const cases = [
    { erase: false, suspend: false, state: "active", live: true },
    { erase: false, suspend: true, state: "suspended", live: false },
    { erase: true, suspend: false, state: "deleting", live: false },
    { erase: true, suspend: true, state: "deleting", live: false },
  ] as const;

  for (const c of cases) {
    it(`erase_after ${c.erase ? "set" : "unset"}, suspended_at ${c.suspend ? "set" : "unset"}: ${c.state}`, async () => {
      const { db, sql, transaction } = await database();
      await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
      await page(sql, "linkspage0000001", "aaaaaaaaaaaaaaaa", "links");
      await page(sql, "contactpage00001", "aaaaaaaaaaaaaaaa", "contact");
      await sql`
        insert into images (id, library_id, creation_id, mime, stored_in)
        values ('image00000000001', 'aaaaaaaaaaaaaaaa', 'contactpage00001', 'image/png', 'r2')
      `;
      if (c.erase) await sql`update libraries set erase_after = now() + interval '7 days'`;
      if (c.suspend)
        await sql`update libraries set suspended_at = now(), suspended_reason = 'phishing'`;

      assert.deepEqual(await getAccess(sql, "aaaaaaaaaaaaaaaa"), { state: c.state, live: c.live });
      // Every public reader follows the view.
      assert.equal((await publicCreationRow(sql, "linkspage0000001")) !== null, c.live);
      assert.equal((await publicCreationRow(sql, "contactpage00001")) !== null, c.live);
      assert.equal((await publicContactData(sql, "contactpage00001")) !== null, c.live);
      assert.equal((await publicEventPage(sql, "linkspage0000001")) !== null, c.live);
      assert.equal(await servableImage(sql, "image00000000001"), servesImages(c.state));
      assert.equal(
        await servableImage(sql, "image00000000001", "contactpage00001"),
        servesImages(c.state),
      );
      // The owner can still sign in, but changes nothing unless active.
      assert.equal(canWrite(c.state), c.state === "active");
      await db.close();
    });
  }

  it("serve nothing for pages or images that don't exist", async () => {
    const { db, sql } = await database();
    assert.equal(await publicCreationRow(sql, "missingpage00001"), null);
    assert.equal(await publicContactData(sql, "missingpage00001"), null);
    assert.equal(await servableImage(sql, "missingimage0001"), false);
    assert.equal(await getAccess(sql, "missinglibrary01"), null);
    await db.close();
  });

  it("keep a vCard to contact pages, and its photo to its own page", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await page(sql, "linkspage0000001", "aaaaaaaaaaaaaaaa", "links");
    await page(sql, "contactpage00001", "aaaaaaaaaaaaaaaa", "contact");
    await sql`
      insert into images (id, library_id, creation_id, mime, stored_in)
      values ('image00000000001', 'aaaaaaaaaaaaaaaa', 'linkspage0000001', 'image/png', 'r2')
    `;
    assert.equal(await publicContactData(sql, "linkspage0000001"), null);
    assert.equal(await servableImage(sql, "image00000000001", "contactpage00001"), false);
    assert.equal(await servableImage(sql, "image00000000001", "linkspage0000001"), true);
    await db.close();
  });

  it("say why a read-only account can't change anything", () => {
    assert.match(readOnlyMessage("suspended"), /suspended/);
    assert.match(readOnlyMessage("deleting"), /Cancel the deletion/);
    assert.equal(canWrite("grace"), true);
    assert.equal(canWrite("unpaid"), true);
    assert.equal(canWrite("lapsed"), false);
    assert.equal(servesImages("lapsed"), true);
  });
});

describe("the Home page", () => {
  it("must be one of the account's own Link Hubs, and clears when the page goes", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await signUp(transaction, "bbbbbbbbbbbbbbbb", "bo-chen");
    await page(sql, "linkspage0000001", "aaaaaaaaaaaaaaaa", "links");
    await page(sql, "contactpage00001", "aaaaaaaaaaaaaaaa", "contact");
    await page(sql, "otherlinks000001", "bbbbbbbbbbbbbbbb", "links");

    await assert.rejects(
      sql`update libraries set home_creation_id = 'contactpage00001' where id = 'aaaaaaaaaaaaaaaa'`,
    );
    await assert.rejects(
      sql`update libraries set home_creation_id = 'otherlinks000001' where id = 'aaaaaaaaaaaaaaaa'`,
    );
    await sql`update libraries set home_creation_id = 'linkspage0000001' where id = 'aaaaaaaaaaaaaaaa'`;
    await sql`delete from creations where id = 'linkspage0000001'`;
    const rows = await sql<{ home_creation_id: string | null }>`
      select home_creation_id from libraries where id = 'aaaaaaaaaaaaaaaa'
    `;
    assert.equal(rows[0]?.home_creation_id, null);
    await db.close();
  });

  it("doesn't stop an account with a Home page from being erased", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await page(sql, "linkspage0000001", "aaaaaaaaaaaaaaaa", "links");
    await sql`update libraries set home_creation_id = 'linkspage0000001' where id = 'aaaaaaaaaaaaaaaa'`;
    await eraseAccount(sql, "aaaaaaaaaaaaaaaa");
    assert.equal((await sql`select 1 from creations`).length, 0);
    await db.close();
  });
});

describe("permanent codes", () => {
  it("are never deleted, outlive their account, and allow one Home code per account", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await sql`insert into codes (code, library_id, target) values ('k7m2x9pd', 'aaaaaaaaaaaaaaaa', 'home')`;
    await assert.rejects(
      sql`insert into codes (code, library_id, target) values ('k7m2x9pe', 'aaaaaaaaaaaaaaaa', 'home')`,
    );
    // Look-alike characters (0, 1, i, l, o, u) are never part of a code.
    await assert.rejects(sql`insert into codes (code, target) values ('k7m2x9p0', 'home')`);
    await assert.rejects(sql`delete from codes where code = 'k7m2x9pd'`, /never deleted/);
    await eraseAccount(sql, "aaaaaaaaaaaaaaaa");
    const rows = await sql<{ library_id: string | null }>`select library_id from codes`;
    assert.deepEqual(rows, [{ library_id: null }]);
    await db.close();
  });
});

describe("the admin log", () => {
  it("is append-only, except that erasing an account clears its id", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await sql`
      insert into admin_actions (admin_id, library_id, action, reason)
      values ('adminadminadmin1', 'aaaaaaaaaaaaaaaa', 'suspend', 'phishing')
    `;
    await assert.rejects(sql`update admin_actions set reason = 'edited'`, /append-only/);
    await assert.rejects(sql`update admin_actions set library_id = null`, /append-only/);
    await assert.rejects(sql`delete from admin_actions`, /append-only/);
    await eraseAccount(sql, "aaaaaaaaaaaaaaaa");
    const rows = await sql<{ library_id: string | null; action: string }>`
      select library_id, action from admin_actions
    `;
    assert.deepEqual(rows, [{ library_id: null, action: "suspend" }]);
    await db.close();
  });
});

describe("security events and analytics", () => {
  it("accept every kind foreseen through the later phases", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    for (const kind of [
      "deletion_requested",
      "account_suspended",
      "username_reclaimed",
      "ai_connected",
      "assistant_paused",
    ]) {
      await sql`insert into security_events (library_id, kind) values ('aaaaaaaaaaaaaaaa', ${kind})`;
    }
    await assert.rejects(
      sql`insert into security_events (library_id, kind) values ('aaaaaaaaaaaaaaaa', 'made_up')`,
    );
    await db.close();
  });

  it("record how a visit arrived, and only the three known ways", async () => {
    const { db, sql, transaction } = await database();
    await signUp(transaction, "aaaaaaaaaaaaaaaa", "ana-lee");
    await page(sql, "linkspage0000001", "aaaaaaaaaaaaaaaa", "links");
    for (const entry of ["page", "username", "code", null]) {
      await sql`
        insert into page_events (creation_id, type, source, visitor, entry)
        values ('linkspage0000001', 'view', 'qr', 'v', ${entry})
      `;
    }
    await assert.rejects(sql`
      insert into page_events (creation_id, type, source, visitor, entry)
      values ('linkspage0000001', 'view', 'qr', 'v', 'elsewhere')
    `);
    await db.close();
  });
});
