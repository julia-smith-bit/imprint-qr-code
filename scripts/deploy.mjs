#!/usr/bin/env node
/**
 * Build for one environment and deploy it: `node scripts/deploy.mjs staging`.
 * The Cloudflare Vite plugin fixes the environment at build time through
 * CLOUDFLARE_ENV, so a build for staging can only ever deploy to staging.
 *
 * Migrations are a separate step, run first: `npm run db:migrate` with
 * DATABASE_URL set to that environment's direct (unpooled) Neon address.
 */
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";

const target = process.argv[2];
if (target !== "staging" && target !== "production") {
  console.error("Usage: node scripts/deploy.mjs <staging|production>");
  process.exit(1);
}

function run(command) {
  console.log(`[deploy] ${target}: ${command}`);
  const { status } = spawnSync(command, {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ...(target === "staging" ? { CLOUDFLARE_ENV: "staging" } : {}) },
  });
  if (status !== 0) process.exit(status ?? 1);
}

run("npm run build");
// The build copies local secrets next to the Worker for `vite preview`. Wrangler
// ignores them when deploying, but they have no reason to be there.
rmSync("dist/server/.dev.vars", { force: true });
run("npx wrangler deploy");
