import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  DOWNLOAD_MAX,
  allowRequest,
  allowRequestDb,
  clientKey,
  resetRateLimit,
} from "./rate-limit.ts";

describe("allowRequest", () => {
  it("allows a burst then blocks until the window resets", () => {
    resetRateLimit();
    const now = 1_000_000;
    for (let i = 0; i < DOWNLOAD_MAX; i += 1) {
      assert.equal(allowRequest("1.1.1.1", now).ok, true);
    }
    const blocked = allowRequest("1.1.1.1", now);
    assert.equal(blocked.ok, false);
    if (blocked.ok) return;
    assert.equal(blocked.retryAfterSec > 0, true);
    assert.equal(allowRequest("2.2.2.2", now).ok, true);
    assert.equal(allowRequest("1.1.1.1", now + 60_000).ok, true);
  });
});

describe("clientKey", () => {
  it("uses the first forwarded address", () => {
    const request = new Request("http://example.com", {
      headers: { "x-forwarded-for": " 8.8.8.8, 1.1.1.1" },
    });
    assert.equal(clientKey(request), "8.8.8.8");
  });

  it("prefers the address Netlify saw over a spoofable forwarded header", () => {
    const request = new Request("http://example.com", {
      headers: {
        "x-forwarded-for": "6.6.6.6",
        "x-nf-client-connection-ip": "9.9.9.9",
      },
    });
    assert.equal(clientKey(request), "9.9.9.9");
  });
});

describe("allowRequestDb", () => {
  async function database() {
    const db = new PGlite();
    for (const file of ["0004_creations.sql", "0005_accounts.sql"]) {
      const url = new URL(`../../netlify/database/migrations/${file}`, import.meta.url);
      await db.exec(await readFile(url, "utf8"));
    }
    const sql = async <T,>(strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.reduce((out, part, i) => `${out}$${i}${part}`);
      return (await db.query<T>(text, values)).rows;
    };
    return { db, sql };
  }

  it("counts across calls, blocks past the max, and resets after the window", async () => {
    const { db, sql } = await database();
    const limit = { max: 3, windowMs: 60_000 };
    const now = 1_700_000_000_000;
    for (let i = 0; i < 3; i += 1) {
      assert.equal((await allowRequestDb(sql, "unlock:1.1.1.1", limit, now + i)).ok, true);
    }
    const blocked = await allowRequestDb(sql, "unlock:1.1.1.1", limit, now + 10_000);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.retryAfterSec, 50);
    assert.equal((await allowRequestDb(sql, "unlock:2.2.2.2", limit, now)).ok, true);
    assert.equal((await allowRequestDb(sql, "unlock:1.1.1.1", limit, now + 60_000)).ok, true);
    await db.close();
  });

  it("stays exact when calls race", async () => {
    const { db, sql } = await database();
    const limit = { max: 5, windowMs: 60_000 };
    const results = await Promise.all(
      Array.from({ length: 12 }, () => allowRequestDb(sql, "account:3.3.3.3", limit, 1)),
    );
    assert.equal(results.filter((result) => result.ok).length, 5);
    await db.close();
  });
});
