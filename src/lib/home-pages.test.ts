/**
 * Home pages (/@name) and permanent codes (/h/<code>): plans/TASKS.md session 4.
 * The database parts run on PGLite with every migration applied.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readdir, readFile } from "node:fs/promises";
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { insertAccount, type SqlTag } from "./account-security.ts";
import { sanitizeEvent } from "./analytics.ts";
import { homeHead, homeHref, scriptJson, trackingSearch } from "./home-head.ts";
import {
  CODE_ALPHABET,
  NEW_OWNER_BANNER_MS,
  ensureHomeCode,
  generateCode,
  homeSettings,
  isCodeShape,
  newOwnerSince,
  setHomeCreation,
  setHomeIndexable,
} from "./home-pages.ts";
import { generatePasscode } from "./library.ts";
import { homeByCode, homeByUsername, publicCreationRow } from "./public-creation.ts";

const PEPPER = "p".repeat(40);
const MIGRATIONS = new URL("../../db/migrations/", import.meta.url);

function tag(run: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>): SqlTag {
  return (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
    return (await run(text, values)).rows;
  }) as SqlTag;
}

async function database() {
  const db = new PGlite();
  for (const file of (await readdir(MIGRATIONS)).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, MIGRATIONS), "utf8"));
  }
  const sql = tag((text, values) => db.query(text, values));
  const transaction = <T>(fn: (tx: SqlTag) => Promise<T>) =>
    db.transaction((tx: Transaction) => fn(tag((text, values) => tx.query(text, values))));
  return { db, sql, transaction };
}

/** An account with one Link Hub and one contact page. */
async function setup() {
  const { db, sql, transaction } = await database();
  await transaction((tx) =>
    insertAccount(
      tx,
      { libraryId: "aaaaaaaaaaaaaaaa", username: "john-doe", passcode: generatePasscode() },
      PEPPER,
    ),
  );
  await sql`
    insert into creations (id, library_id, kind, title, data) values
      ('linkspage0000001', 'aaaaaaaaaaaaaaaa', 'links', 'First', '{"links":[]}'),
      ('linkspage0000002', 'aaaaaaaaaaaaaaaa', 'links', 'Second', '{"links":[]}'),
      ('contactpage00001', 'aaaaaaaaaaaaaaaa', 'contact', 'Card', '{"name":"John"}')
  `;
  return { db, sql, transaction };
}

describe("permanent codes", () => {
  it("are 8 characters with no look-alikes, and the database accepts them", async () => {
    const { db, sql } = await database();
    for (let i = 0; i < 200; i += 1) {
      const code = generateCode();
      assert.equal(isCodeShape(code), true, code);
      assert.doesNotMatch(code, /[01ilou]/);
    }
    for (const char of "01ilou") assert.equal(CODE_ALPHABET.includes(char), false, char);
    await sql`insert into codes (code, target) values (${generateCode()}, 'home')`;
    assert.equal(isCodeShape("K7M2X9PD"), false);
    assert.equal(isCodeShape("k7m2x9p"), false);
    await db.close();
  });

  it("give an account one Home code that never changes", async () => {
    const { db, sql } = await setup();
    const first = await ensureHomeCode(sql, "aaaaaaaaaaaaaaaa");
    assert.equal(await ensureHomeCode(sql, "aaaaaaaaaaaaaaaa"), first);
    assert.equal((await sql`select 1 from codes`).length, 1);
    await db.close();
  });
});

describe("choosing the Home page", () => {
  it("takes the account's own Link Hubs, and makes the Home code on first use", async () => {
    const { db, sql } = await setup();
    assert.deepEqual(await homeSettings(sql, "aaaaaaaaaaaaaaaa"), {
      homeId: null,
      homeCode: null,
      indexable: true,
    });
    assert.equal(await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000001"), "set");
    const settings = await homeSettings(sql, "aaaaaaaaaaaaaaaa");
    assert.equal(settings.homeId, "linkspage0000001");
    assert.equal(isCodeShape(settings.homeCode), true);
    // Switching keeps the same code: printed codes follow the Home page.
    assert.equal(await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000002"), "set");
    assert.equal((await homeSettings(sql, "aaaaaaaaaaaaaaaa")).homeCode, settings.homeCode);
    assert.equal(await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", null), "cleared");
    assert.equal((await homeSettings(sql, "aaaaaaaaaaaaaaaa")).homeId, null);
    await db.close();
  });

  it("refuses contact pages and other accounts' pages", async () => {
    const { db, sql, transaction } = await setup();
    await transaction((tx) =>
      insertAccount(
        tx,
        { libraryId: "bbbbbbbbbbbbbbbb", username: "bo-chen", passcode: generatePasscode() },
        PEPPER,
      ),
    );
    assert.equal(await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "contactpage00001"), "not-links");
    assert.equal(await setHomeCreation(sql, "bbbbbbbbbbbbbbbb", "linkspage0000001"), "not-found");
    assert.equal((await homeSettings(sql, "bbbbbbbbbbbbbbbb")).homeId, null);
    await db.close();
  });

  it("can be hidden from search engines", async () => {
    const { db, sql } = await setup();
    await setHomeIndexable(sql, "aaaaaaaaaaaaaaaa", false);
    assert.equal((await homeSettings(sql, "aaaaaaaaaaaaaaaa")).indexable, false);
    await db.close();
  });
});

describe("/@name and /h/<code>", () => {
  it("show the Home page, found by key, and follow a new choice", async () => {
    const { db, sql } = await setup();
    assert.deepEqual(await homeByUsername(sql, "johndoe"), { found: false, reason: "no-home" });
    await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000001");
    const code = (await homeSettings(sql, "aaaaaaaaaaaaaaaa")).homeCode!;

    const byName = await homeByUsername(sql, "johndoe");
    assert.equal(byName.found && byName.row.id, "linkspage0000001");
    assert.equal(byName.found && byName.row.username, "john-doe");
    const byCode = await homeByCode(sql, code);
    assert.equal(byCode.found && byCode.row.id, "linkspage0000001");

    await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000002");
    const moved = await homeByCode(sql, code);
    assert.equal(moved.found && moved.row.id, "linkspage0000002");
    await db.close();
  });

  it("go offline with the account", async () => {
    const { db, sql } = await setup();
    await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000001");
    const code = (await homeSettings(sql, "aaaaaaaaaaaaaaaa")).homeCode!;
    await sql`update libraries set suspended_at = now() where id = 'aaaaaaaaaaaaaaaa'`;
    assert.deepEqual(await homeByUsername(sql, "johndoe"), { found: false, reason: "unavailable" });
    assert.deepEqual(await homeByCode(sql, code), { found: false, reason: "unavailable" });
    await db.close();
  });

  it("say an erased account's code is gone forever, and its held name is unavailable", async () => {
    const { db, sql } = await setup();
    await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000001");
    const code = (await homeSettings(sql, "aaaaaaaaaaaaaaaa")).homeCode!;
    // What the erase job does (session 6): hold the name, then delete the account.
    await sql`
      update usernames set status = 'held', library_id = null, reason = 'deleted',
        available_at = now() + interval '90 days'
      where library_id = 'aaaaaaaaaaaaaaaa'
    `;
    await sql`delete from libraries where id = 'aaaaaaaaaaaaaaaa'`;
    assert.deepEqual(await homeByCode(sql, code), { found: false, reason: "gone" });
    assert.deepEqual(await homeByUsername(sql, "johndoe"), { found: false, reason: "unavailable" });
    await db.close();
  });

  it("know nothing of names and codes that don't exist", async () => {
    const { db, sql } = await setup();
    assert.deepEqual(await homeByUsername(sql, "nobodyhere"), { found: false, reason: "unknown" });
    assert.deepEqual(await homeByUsername(sql, "identicuz"), { found: false, reason: "unknown" });
    assert.deepEqual(await homeByCode(sql, "k7m2x9pd"), { found: false, reason: "unknown" });
    await db.close();
  });

  it("let /l/<id> know which page is the Home page", async () => {
    const { db, sql } = await setup();
    await setHomeCreation(sql, "aaaaaaaaaaaaaaaa", "linkspage0000001");
    assert.equal((await publicCreationRow(sql, "linkspage0000001"))?.home_of, "john-doe");
    assert.equal((await publicCreationRow(sql, "linkspage0000002"))?.home_of, null);
    await db.close();
  });
});

describe("the new-owner banner", () => {
  const now = new Date("2026-11-16T12:00:00Z");
  it("shows for 30 days after a name changed hands, and never for a first owner", () => {
    const since = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);
    assert.equal(newOwnerSince(since, true, now)?.toISOString(), since.toISOString());
    assert.equal(newOwnerSince(since, false, now), null);
    assert.equal(newOwnerSince(new Date(now.getTime() - NEW_OWNER_BANNER_MS - 1), true, now), null);
    assert.equal(newOwnerSince(null, true, now), null);
  });
});

describe("the head of /@name and /h/<code>", () => {
  const base = {
    title: "Café Cozimo",
    bio: "Menus </script><script>alert(1)</script>",
    username: "cozimo",
    canonical: "https://identicuz.com/@cozimo",
    verifiedOrg: null,
  };

  it("is indexed with a canonical and ProfilePage data only when allowed", () => {
    const indexed = homeHead({ ...base, indexable: true, profile: true });
    assert.equal(
      indexed.meta.some((m) => "name" in m && m.name === "robots"),
      false,
    );
    assert.deepEqual(indexed.links, [{ rel: "canonical", href: base.canonical }]);
    assert.equal(indexed.scripts.length, 1);
    // A value can't close the script element.
    assert.doesNotMatch(indexed.scripts[0]!.children, /<\/script>/i);

    const hidden = homeHead({ ...base, indexable: false, profile: true });
    assert.equal(
      hidden.meta.some((m) => "content" in m && m.content === "noindex, nofollow"),
      true,
    );
    assert.deepEqual(hidden.links, []);
    assert.deepEqual(hidden.scripts, []);
  });

  it("escapes < in structured data", () => {
    assert.equal(scriptJson({ a: "</script>" }), '{"a":"\\u003c/script>"}');
  });

  it("build the redirect address from the stored name and kept tags only", () => {
    assert.equal(homeHref("john-doe", {}), "/@john-doe");
    assert.equal(
      homeHref("john-doe", { s: "q", utm_source: "ig", next: "//evil.example" } as never),
      "/@john-doe?s=q&utm_source=ig",
    );
  });

  it("keep only the QR marker and campaign tags on a redirect", () => {
    assert.deepEqual(
      trackingSearch({
        s: "q",
        utm_source: "ig",
        utm_campaign: "spring",
        next: "https://evil.example",
        redirect: "//evil.example",
        utm_medium: 42,
      }),
      { s: "q", utm_source: "ig", utm_campaign: "spring" },
    );
  });
});

describe("visit entry in analytics", () => {
  it("records how the visit arrived, and ignores anything else", () => {
    const base = { id: "linkspage0000001", type: "view", source: "qr" };
    assert.equal(sanitizeEvent({ ...base, entry: "username" }, "identicuz.com")?.entry, "username");
    assert.equal(sanitizeEvent({ ...base, entry: "code" }, "identicuz.com")?.entry, "code");
    assert.equal(sanitizeEvent({ ...base, entry: "elsewhere" }, "identicuz.com")?.entry, null);
    assert.equal(sanitizeEvent(base, "identicuz.com")?.entry, null);
  });
});
