#!/usr/bin/env node
/**
 * Applies db/migrations/*.sql to DATABASE_URL: Neon's direct (unpooled) address,
 * never Hyperdrive. Each file runs once, in one transaction, and is recorded
 * with a checksum in `_migrations`.
 *
 *   npm run db:migrate              apply what's pending
 *   npm run db:migrate -- --dry-run list what's pending, change nothing
 *   npm run db:migrate -- --check   fail if the database and db/migrations disagree
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { pendingMigrations } from "./migration-plan.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("[migrate] DATABASE_URL isn't set: nothing to migrate.");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");
const check = process.argv.includes("--check");

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "db", "migrations");

/** Any number will do, as long as every runner uses the same one. */
const ADVISORY_LOCK = 7_204_118;

/** Git may check a file out with either line ending: that isn't a change. */
const checksum = (text) =>
  createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");

async function main() {
  const entries = await readdir(migrationsDir);
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    // Two runs at once would apply the same file twice. Released on disconnect.
    await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK]);
    // Waiting on a busy table fails fast instead of freezing the site.
    await client.query("SET lock_timeout = '5s'");
    await client.query("SET statement_timeout = '60s'");
    await client.query(
      "CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
    );
    await client.query("ALTER TABLE _migrations ADD COLUMN IF NOT EXISTS checksum TEXT");
    const applied = (await client.query("SELECT name, checksum FROM _migrations")).rows;

    const problems = [];
    for (const row of applied) {
      if (!entries.includes(row.name)) {
        problems.push(`${row.name} was applied but isn't in db/migrations`);
      } else if (row.checksum) {
        const text = await readFile(join(migrationsDir, row.name), "utf8");
        if (checksum(text) !== row.checksum) {
          problems.push(`${row.name} changed after it was applied (add a new migration instead)`);
        }
      }
    }
    if (problems.length > 0) {
      for (const problem of problems) console.error(`[migrate] ${problem}`);
      process.exit(1);
    }

    const pending = pendingMigrations(entries, applied.map((row) => row.name));
    if (check) {
      console.log(`[migrate] in step: ${applied.length} applied, ${pending.length} pending.`);
      return;
    }
    if (dryRun) {
      for (const { name } of pending) console.log(`[migrate] would apply ${name}`);
      console.log(`[migrate] ${pending.length} pending.`);
      return;
    }

    for (const { name } of pending) {
      const text = await readFile(join(migrationsDir, name), "utf8");
      try {
        await client.query("BEGIN");
        // pg's simple-query protocol runs a whole multi-statement file at once.
        await client.query(text);
        await client.query("INSERT INTO _migrations (name, checksum) VALUES ($1, $2)", [
          name,
          checksum(text),
        ]);
        await client.query("COMMIT");
      } catch (err) {
        console.error(`[migrate] error applying ${name}`);
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      }
      console.log(`[migrate] applied ${name}`);
    }
    console.log(
      pending.length ? `[migrate] done: ${pending.length} applied.` : "[migrate] up to date.",
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[migrate] failed:", err?.message || err);
  // pg errors carry the context needed to debug a bad SQL file.
  for (const key of ["code", "detail", "hint", "position", "where"]) {
    if (err?.[key] != null) console.error(`[migrate]   ${key}: ${err[key]}`);
  }
  process.exit(1);
});
