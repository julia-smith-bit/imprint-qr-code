import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import {
  FREEZE_MS,
  findByPasscode,
  insertAccount,
  isFrozen,
  issueRecoveryKey,
  passcodeMatches,
  recordEvent,
  recoverWithKey,
  securityState,
  setNewPasscode,
  type SqlTag,
} from "./account-security.ts";
import {
  RECOVERY_LINK_MS,
  RECOVERY_WAIT_MS,
  cancelEmailRecovery,
  completeEmailRecovery,
  confirmEmailVerification,
  decryptEmail,
  emailStatus,
  encryptEmail,
  generateEmailCode,
  maskEmail,
  openEmailRecovery,
  pendingEmailRecovery,
  removeEmail,
  requestEmailRecovery,
  startEmailVerification,
  verifiedEmail,
} from "./account-email.ts";
import {
  generatePasscode,
  generateRecoveryKey,
  isRecoveryKeyShape,
  normalizePasscode,
  normalizeRecoveryKey,
  passcodeHash,
  passcodeHmac,
} from "./library.ts";

const PEPPER = "p".repeat(40);
const KEYS = { pepper: PEPPER, encryptionKey: "e".repeat(40) };
const NOW = new Date("2026-10-19T12:00:00Z");

function tag(run: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>): SqlTag {
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
    return (await run(text, values)).rows;
  }) as SqlTag;
}

/** A fresh database with every migration applied, as production has. */
async function database() {
  const db = new PGlite();
  const dir = new URL("../../db/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  }
  const sql = tag((text, values) => db.query(text, values));
  const transaction = <T>(fn: (tx: SqlTag) => Promise<T>) =>
    db.transaction((tx: Transaction) => fn(tag((text, values) => tx.query(text, values))));
  return { db, sql, transaction };
}

/** A library as createAccount makes it, returning its id and passcode. */
async function account(sql: SqlTag, id: string, username: string) {
  const passcode = generatePasscode();
  await sql`
    insert into libraries (id, code_hmac, username)
    values (${id}, ${await passcodeHmac(normalizePasscode(passcode), PEPPER)}, ${username})
  `;
  return { id, passcode: normalizePasscode(passcode) };
}

async function sessionVersion(sql: SqlTag, id: string): Promise<number> {
  const rows = await sql<{ session_version: number }>`
    select session_version from libraries where id = ${id}
  `;
  return Number(rows[0]?.session_version);
}

describe("recovery keys", () => {
  it("are 25 Crockford characters in five groups, and forgive typing slips", () => {
    const key = generateRecoveryKey();
    assert.match(key, /^[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){4}$/);
    assert.equal(isRecoveryKeyShape(normalizeRecoveryKey(key.toLowerCase())), true);
    assert.equal(isRecoveryKeyShape(normalizeRecoveryKey(generatePasscode())), false);
  });
});

describe("creating an account", () => {
  it("issues the passcode and the recovery key together, and both work", async () => {
    const { db, sql, transaction } = await database();
    const passcode = generatePasscode();
    const created = await transaction((tx) =>
      insertAccount(tx, { libraryId: "aaaaaaaaaaaaaaaa", username: "alice", passcode }, PEPPER),
    );
    assert.ok(created);
    assert.equal(created.passcode, passcode);
    assert.equal(isRecoveryKeyShape(normalizeRecoveryKey(created.recoveryKey)), true);

    const found = await findByPasscode(sql, normalizePasscode(passcode), PEPPER);
    assert.equal(found?.id, "aaaaaaaaaaaaaaaa");
    assert.equal((await securityState(sql, "aaaaaaaaaaaaaaaa", NOW)).hasRecoveryKey, true);

    const recovered = await transaction((tx) =>
      recoverWithKey(tx, { username: "alice", recoveryKey: created.recoveryKey }, PEPPER, NOW),
    );
    assert.equal(recovered?.libraryId, "aaaaaaaaaaaaaaaa");
    await db.close();
  });

  it("makes nothing when the username is taken by key", async () => {
    const { db, sql, transaction } = await database();
    await account(sql, "aaaaaaaaaaaaaaaa", "john-doe");
    const created = await transaction((tx) =>
      insertAccount(
        tx,
        { libraryId: "bbbbbbbbbbbbbbbb", username: "john_doe", passcode: generatePasscode() },
        PEPPER,
      ),
    );
    assert.equal(created, null);
    const libraries = await sql`select id from libraries where id = 'bbbbbbbbbbbbbbbb'`;
    const keys = await sql`select 1 from recovery_keys where library_id = 'bbbbbbbbbbbbbbbb'`;
    assert.equal(libraries.length + keys.length, 0);
    await db.close();
  });
});

describe("passcode hashing", () => {
  it("depends on the pepper, so a leaked database alone can't test guesses", async () => {
    const code = normalizePasscode(generatePasscode());
    const a = await passcodeHmac(code, PEPPER);
    assert.equal(a, await passcodeHmac(code, PEPPER));
    assert.notEqual(a, await passcodeHmac(code, "q".repeat(40)));
    assert.notEqual(a, await passcodeHash(code));
    assert.match(a, /^[0-9a-f]{64}$/);
  });
});

describe("unlocking", () => {
  it("finds the library by its passcode, and nothing by a wrong one", async () => {
    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const found = await findByPasscode(sql, lib.passcode, PEPPER);
    assert.deepEqual(found, { id: lib.id, username: "alice", sessionVersion: 1 });
    assert.equal(await findByPasscode(sql, normalizePasscode(generatePasscode()), PEPPER), null);
    assert.equal(await findByPasscode(sql, lib.passcode, "q".repeat(40)), null);
    await db.close();
  });

  it("upgrades a pre-pepper library the first time it unlocks", async () => {
    const { db, sql } = await database();
    const passcode = normalizePasscode(generatePasscode());
    await sql`
      insert into libraries (id, code_hash, username)
      values ('bbbbbbbbbbbbbbbb', ${await passcodeHash(passcode)}, 'bob')
    `;
    const found = await findByPasscode(sql, passcode, PEPPER);
    assert.equal(found?.id, "bbbbbbbbbbbbbbbb");
    const rows = await sql<{ code_hash: string | null; code_hmac: string | null }>`
      select code_hash, code_hmac from libraries where id = 'bbbbbbbbbbbbbbbb'
    `;
    assert.equal(rows[0]?.code_hash, null);
    assert.equal(rows[0]?.code_hmac, await passcodeHmac(passcode, PEPPER));
    assert.equal((await findByPasscode(sql, passcode, PEPPER))?.id, "bbbbbbbbbbbbbbbb");
    await db.close();
  });

  it("refuses a library with no passcode hash at all", async () => {
    const { db, sql } = await database();
    await assert.rejects(sql`insert into libraries (id, username) values ('cccccccccccccccc', 'carol')`);
    await db.close();
  });
});

describe("replacing the passcode", () => {
  it("keeps the data, kills the old passcode and signs out other devices", async () => {
    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    await sql`
      insert into creations (id, library_id, kind, data)
      values ('pppppppppppppppp', ${lib.id}, 'links', '{}')
    `;
    assert.equal(await passcodeMatches(sql, lib.id, lib.passcode, PEPPER), true);
    assert.equal(await passcodeMatches(sql, lib.id, generatePasscode(), PEPPER), false);

    const result = await setNewPasscode(sql, lib.id, PEPPER);
    assert.ok(result);
    assert.equal(result.sessionVersion, 2);
    assert.equal(await sessionVersion(sql, lib.id), 2);
    assert.equal(await findByPasscode(sql, lib.passcode, PEPPER), null);
    const found = await findByPasscode(sql, normalizePasscode(result.passcode), PEPPER);
    assert.equal(found?.id, lib.id);
    const pages = await sql`select id from creations where library_id = ${lib.id}`;
    assert.equal(pages.length, 1);
    await db.close();
  });

  it("checks the proof against this library only", async () => {
    const { db, sql } = await database();
    const alice = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const bob = await account(sql, "bbbbbbbbbbbbbbbb", "bob");
    assert.equal(await passcodeMatches(sql, alice.id, bob.passcode, PEPPER), false);
    await db.close();
  });
});

describe("recovering with the recovery key", () => {
  it("works once: new passcode and key, devices out, actions frozen", async () => {
    const { db, sql, transaction } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const key = await issueRecoveryKey(sql, lib.id, PEPPER);

    const recovered = await transaction((tx) =>
      recoverWithKey(tx, { username: "alice", recoveryKey: key.toLowerCase() }, PEPPER, NOW),
    );
    assert.ok(recovered);
    assert.equal(recovered.libraryId, lib.id);
    assert.equal(recovered.sessionVersion, 2);
    assert.notEqual(normalizeRecoveryKey(recovered.recoveryKey), normalizeRecoveryKey(key));
    assert.equal(await findByPasscode(sql, lib.passcode, PEPPER), null);
    assert.equal(
      (await findByPasscode(sql, normalizePasscode(recovered.passcode), PEPPER))?.id,
      lib.id,
    );
    assert.equal(await isFrozen(sql, lib.id, NOW), true);
    assert.equal(await isFrozen(sql, lib.id, new Date(NOW.getTime() + FREEZE_MS + 1)), false);

    // The used key is burned; the new one works.
    const again = await transaction((tx) =>
      recoverWithKey(tx, { username: "alice", recoveryKey: key }, PEPPER, NOW),
    );
    assert.equal(again, null);
    const state = await securityState(sql, lib.id, NOW);
    assert.equal(state.hasRecoveryKey, true);
    assert.equal(state.events[0]?.kind, "recovery_key_used");
    assert.ok(state.frozenUntil);
    const next = await transaction((tx) =>
      recoverWithKey(tx, { username: "alice", recoveryKey: recovered.recoveryKey }, PEPPER, NOW),
    );
    assert.equal(next?.libraryId, lib.id);
    await db.close();
  });

  it("needs the right username with the key", async () => {
    const { db, sql, transaction } = await database();
    const alice = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    await account(sql, "bbbbbbbbbbbbbbbb", "bob");
    const key = await issueRecoveryKey(sql, alice.id, PEPPER);
    const wrong = await transaction((tx) =>
      recoverWithKey(tx, { username: "bob", recoveryKey: key }, PEPPER, NOW),
    );
    assert.equal(wrong, null);
    // The failed try didn't burn alice's key.
    assert.equal((await securityState(sql, alice.id, NOW)).hasRecoveryKey, true);
    await db.close();
  });

  it("lets only one of two racing requests win", async () => {
    const { db, sql, transaction } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const key = await issueRecoveryKey(sql, lib.id, PEPPER);
    const results = await Promise.all(
      [0, 1].map(() =>
        transaction((tx) => recoverWithKey(tx, { username: "alice", recoveryKey: key }, PEPPER, NOW)),
      ),
    );
    assert.equal(results.filter(Boolean).length, 1);
    await db.close();
  });

  it("a replaced key stops working", async () => {
    const { db, sql, transaction } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const first = await issueRecoveryKey(sql, lib.id, PEPPER);
    await issueRecoveryKey(sql, lib.id, PEPPER);
    const result = await transaction((tx) =>
      recoverWithKey(tx, { username: "alice", recoveryKey: first }, PEPPER, NOW),
    );
    assert.equal(result, null);
    await db.close();
  });
});

describe("security events", () => {
  it("lists the latest first", async () => {
    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    await recordEvent(sql, lib.id, "recovery_key_created");
    await recordEvent(sql, lib.id, "passcode_replaced");
    const state = await securityState(sql, lib.id, NOW);
    assert.deepEqual(
      state.events.map((event) => event.kind),
      ["passcode_replaced", "recovery_key_created"],
    );
    assert.equal(state.frozenUntil, null);
    await db.close();
  });
});

describe("email", () => {
  it("encrypts the address and never stores it in plain text", async () => {
    const sealed = await encryptEmail("someone@example.com", KEYS.encryptionKey);
    assert.equal(sealed.includes("someone"), false);
    assert.equal(await decryptEmail(sealed, KEYS.encryptionKey), "someone@example.com");
    assert.equal(await decryptEmail(sealed, "x".repeat(40)), null);
    assert.equal(maskEmail("someone@example.com"), "so•••@example.com");
    assert.match(generateEmailCode(), /^\d{6}$/);

    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    await startEmailVerification(sql, lib.id, "someone@example.com", KEYS, NOW);
    const raw = await db.query("select * from account_emails");
    assert.equal(JSON.stringify(raw.rows).includes("someone"), false);
    await db.close();
  });

  it("verifies with the emailed code, with limited tries", async () => {
    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const started = await startEmailVerification(sql, lib.id, "a@example.com", KEYS, NOW);
    assert.ok(started.ok);
    if (!started.ok) return;
    const wrong = started.code === "000000" ? "111111" : "000000";
    assert.equal(await confirmEmailVerification(sql, lib.id, wrong, KEYS, NOW), "wrong");
    assert.equal(await verifiedEmail(sql, lib.id, KEYS), null);
    assert.equal(
      await confirmEmailVerification(sql, lib.id, started.code, KEYS, NOW),
      "verified",
    );
    assert.equal(await verifiedEmail(sql, lib.id, KEYS), "a@example.com");
    assert.deepEqual(await emailStatus(sql, lib.id, KEYS), {
      masked: "a•••@example.com",
      verified: true,
    });
    // A verified address must be removed before another is added.
    const swap = await startEmailVerification(sql, lib.id, "b@example.com", KEYS, NOW);
    assert.equal(swap.ok, false);
    await db.close();
  });

  it("burns the code after five wrong tries, and when it expires", async () => {
    const { db, sql } = await database();
    const lib = await account(sql, "aaaaaaaaaaaaaaaa", "alice");
    const started = await startEmailVerification(sql, lib.id, "a@example.com", KEYS, NOW);
    if (!started.ok) throw new Error("expected a code");
    const wrong = started.code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i += 1) {
      assert.equal(await confirmEmailVerification(sql, lib.id, wrong, KEYS, NOW), "wrong");
    }
    assert.equal(
      await confirmEmailVerification(sql, lib.id, started.code, KEYS, NOW),
      "expired",
    );
    const fresh = await startEmailVerification(sql, lib.id, "a@example.com", KEYS, NOW);
    if (!fresh.ok) throw new Error("expected a code");
    const late = new Date(NOW.getTime() + 16 * 60 * 1000);
    assert.equal(await confirmEmailVerification(sql, lib.id, fresh.code, KEYS, late), "expired");
    await db.close();
  });

  async function verified(sql: SqlTag, id: string, username: string, email: string) {
    const lib = await account(sql, id, username);
    const started = await startEmailVerification(sql, lib.id, email, KEYS, NOW);
    if (!started.ok) throw new Error("expected a code");
    await confirmEmailVerification(sql, lib.id, started.code, KEYS, NOW);
    return lib;
  }

  it("recovers only after the 72-hour wait, with the right username and address", async () => {
    const { db, sql, transaction } = await database();
    const lib = await verified(sql, "aaaaaaaaaaaaaaaa", "alice", "a@example.com");
    assert.equal(
      await requestEmailRecovery(sql, { username: "alice", email: "x@example.com" }, KEYS, NOW),
      null,
    );
    assert.equal(
      await requestEmailRecovery(sql, { username: "nobody", email: "a@example.com" }, KEYS, NOW),
      null,
    );
    const request = await requestEmailRecovery(
      sql,
      { username: "alice", email: "a@example.com" },
      KEYS,
      NOW,
    );
    assert.ok(request);
    assert.equal(request.email, "a@example.com");

    const opened = await openEmailRecovery(sql, request.token, KEYS, NOW);
    assert.equal(opened.state, "waiting");
    if (opened.state === "waiting") assert.equal(opened.justScheduled, true);
    assert.ok(await pendingEmailRecovery(sql, lib.id, NOW));
    const early = await transaction((tx) => completeEmailRecovery(tx, request.token, PEPPER, NOW));
    assert.equal(early, null);
    // The old passcode still works during the wait.
    assert.equal((await findByPasscode(sql, lib.passcode, PEPPER))?.id, lib.id);

    const later = new Date(NOW.getTime() + RECOVERY_WAIT_MS + 1000);
    assert.equal((await openEmailRecovery(sql, request.token, KEYS, later)).state, "ready");
    const done = await transaction((tx) => completeEmailRecovery(tx, request.token, PEPPER, later));
    assert.equal(done?.libraryId, lib.id);
    assert.equal(await findByPasscode(sql, lib.passcode, PEPPER), null);
    assert.equal((await openEmailRecovery(sql, request.token, KEYS, later)).state, "invalid");
    // The address survives the recovery.
    assert.equal(await verifiedEmail(sql, lib.id, KEYS), "a@example.com");
    await db.close();
  });

  it("can be cancelled, and the link expires when left unopened", async () => {
    const { db, sql, transaction } = await database();
    const lib = await verified(sql, "aaaaaaaaaaaaaaaa", "alice", "a@example.com");
    const input = { username: "alice", email: "a@example.com" };
    const first = await requestEmailRecovery(sql, input, KEYS, NOW);
    assert.ok(first);
    await openEmailRecovery(sql, first.token, KEYS, NOW);
    assert.equal(await cancelEmailRecovery(sql, lib.id), true);
    const later = new Date(NOW.getTime() + RECOVERY_WAIT_MS + 1000);
    assert.equal(
      await transaction((tx) => completeEmailRecovery(tx, first.token, PEPPER, later)),
      null,
    );

    const second = await requestEmailRecovery(sql, input, KEYS, NOW);
    assert.ok(second);
    const stale = new Date(NOW.getTime() + RECOVERY_LINK_MS + 1000);
    assert.equal((await openEmailRecovery(sql, second.token, KEYS, stale)).state, "invalid");
    await db.close();
  });

  it("a new request keeps a running countdown instead of restarting it", async () => {
    const { db, sql } = await database();
    await verified(sql, "aaaaaaaaaaaaaaaa", "alice", "a@example.com");
    const input = { username: "alice", email: "a@example.com" };
    const first = await requestEmailRecovery(sql, input, KEYS, NOW);
    assert.ok(first);
    const opened = await openEmailRecovery(sql, first.token, KEYS, NOW);
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);
    const second = await requestEmailRecovery(sql, input, KEYS, later);
    assert.ok(second);
    assert.equal((await openEmailRecovery(sql, first.token, KEYS, later)).state, "invalid");
    const reopened = await openEmailRecovery(sql, second.token, KEYS, later);
    assert.equal(reopened.state, "waiting");
    if (opened.state === "waiting" && reopened.state === "waiting") {
      assert.equal(reopened.readyAt, opened.readyAt);
    }
    await db.close();
  });

  it("removing the address cancels a recovery in flight", async () => {
    const { db, sql } = await database();
    const lib = await verified(sql, "aaaaaaaaaaaaaaaa", "alice", "a@example.com");
    const request = await requestEmailRecovery(
      sql,
      { username: "alice", email: "a@example.com" },
      KEYS,
      NOW,
    );
    assert.ok(request);
    assert.equal(await removeEmail(sql, lib.id), true);
    assert.equal((await openEmailRecovery(sql, request.token, KEYS, NOW)).state, "invalid");
    assert.equal(await emailStatus(sql, lib.id, KEYS), null);
    await db.close();
  });
});
