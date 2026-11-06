#!/usr/bin/env node
/**
 * Generate an environment's permanent secrets and store them on its Worker:
 * `node scripts/set-secrets.mjs staging` or `production`. Deploy once first, so
 * the Worker exists. The values are never printed.
 *
 * Production also writes them to a file in your home folder, because they exist
 * nowhere else: move them to your password manager, keep a second offline copy,
 * then delete the file. Changing the pepper locks out every account and changing
 * the email key makes stored emails unreadable (plans/master-plan.md, ground
 * rule 3), so this refuses to run on a Worker that already has them.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const target = process.argv[2];
if (target !== "staging" && target !== "production") {
  console.error("Usage: node scripts/set-secrets.mjs <staging|production>");
  process.exit(1);
}
const envFlag = target === "staging" ? " --env staging" : "";

function wrangler(args, input) {
  return spawnSync(`npx wrangler ${args}${envFlag}`, {
    shell: true,
    encoding: "utf8",
    input,
    stdio: ["pipe", "pipe", "inherit"],
  });
}

const existing = wrangler("secret list --format json");
if (existing.status !== 0) {
  console.error("[secrets] Couldn't list this Worker's secrets. Is it deployed, and are you logged in?");
  process.exit(1);
}
if (existing.stdout.includes("IMPRINT_PASSCODE_PEPPER")) {
  console.error(`[secrets] ${target} already has its secrets. They must not change, so nothing was done.`);
  process.exit(1);
}

const backup = join(homedir(), "identicuz-production-secrets.txt");
if (target === "production" && existsSync(backup)) {
  console.error(`[secrets] ${backup} already exists. Move it somewhere safe first; nothing was done.`);
  process.exit(1);
}

const secrets = {
  IMPRINT_SESSION_SECRET: randomBytes(48).toString("base64url"),
  IMPRINT_PASSCODE_PEPPER: randomBytes(48).toString("base64url"),
  IMPRINT_EMAIL_KEY: randomBytes(48).toString("base64url"),
};

// The backup comes first: secrets stored on the Worker can never be read back.
if (target === "production") {
  const lines = Object.entries(secrets).map(([name, value]) => `${name}=${value}`);
  writeFileSync(backup, `${lines.join("\n")}\n`, { mode: 0o600 });
  console.log(`[secrets] Saved a copy to ${backup}`);
  console.log("[secrets] Move it to your password manager, keep an offline copy, then delete the file.");
}

const stored = wrangler("secret bulk", JSON.stringify(secrets));
if (stored.status !== 0) {
  console.error("[secrets] Cloudflare refused them. Check the error above before trying again.");
  process.exit(1);
}
console.log(`[secrets] ${target}: ${Object.keys(secrets).join(", ")} are set.`);
