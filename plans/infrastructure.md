# Identicuz infrastructure: Cloudflare production, CI/CD pipelines, and costs

## Context

Imprint is becoming **Identicuz** (renamed from the earlier working name Lyynki). `identicuz.com` serves the marketing website (a separate project, `plans/landing.md`) and the public pages; `studio.identicuz.com` serves the studio. The domain is bought the week of 2026-11-03. **Update 2026-11-05: the port is on the `cloudflare-port` branch, and `wrangler.jsonc` is the source of truth for routes.** Where this file and `plans/master-plan.md` disagree, its 5 Nov revision list wins. Before the port it ran on Netlify: one site, Netlify Functions, Netlify Database (Neon underneath), manual deploys from the CLI. Pushing to GitHub deploys nothing, and there are no automated checks.

**Decisions made:**
- **Production moves to Cloudflare** (Workers, with Hyperdrive in front of Postgres).
- **The database moves to a Neon account we own.** It no longer lives inside the hosting provider.
- **Proper CI/CD on GitHub Actions** for checks, migrations, previews, staging and production deploys.
- **Not AWS, and not a mixed AWS + Cloudflare setup.** One main platform, plus managed services per capability (Neon, Stripe, Resend).
- **Netlify is not the testing environment.** Testing has to run on the same runtime as production. Netlify's remaining job is the permanent redirector for `imprint-qr.netlify.app` (§10).

**Why Cloudflare, briefly:**
- Identicuz is read-heavy and global: pages scanned on phones anywhere, in bursts.
- It attracts bots and phishing.
- Its future features map onto ready-made pieces: queues, cron, object storage, real-time, custom domains for users.
- Cloudflare runs code worldwide, has almost no cold starts, charges no bandwidth fees, and has a firewall, bot protection and rate limiting built in.

The full comparison (Netlify, Cloudflare, AWS, mixed) is in the chat that produced this plan; §12 has the costs.

**The decisions we can't undo** (more important than the host):
1. **The domain.** Every printed QR code depends on it forever.
2. **The data.** Kept in our own Neon account, with backups outside it.
3. **The link format in QR codes.** Already right: account-bound permanent ids, never usernames (`plans/usernames.md` §1).
4. **The passkey domain (WebAuthn `rpID`).** Passkeys are bound to a domain. Changing it later breaks every enrolled passkey. Decide it before passkeys ship (§9).
5. **The secrets that protect stored data.**
   - `IMPRINT_PASSCODE_PEPPER`: losing or changing it breaks every passcode.
   - `IMPRINT_EMAIL_KEY`: losing it makes every stored email unreadable.
   - Treat both like data. Back them up offline (§8.1).

If we handle those, the host can change later in days, not months.

Facts and prices were checked on 2026-10-30. Re-check prices before go-live; they're listed with sources at the end.

---

## 1. Where we stand (checked in code at `5edb71c`)

| Area | Today | Tied to Netlify? |
|---|---|---|
| Framework | TanStack Start + React 19, built through Nitro with `preset: "netlify"` (`vite.config.ts`) | Build output only |
| Server config | `readEnv` reads `process.env`, then the `Netlify.env` global (`src/lib/env.server.ts`) | Yes (fallback) |
| Database | `pg` Pool kept on `globalThis`, from `DATABASE_URL` or `NETLIFY_DB_URL` (`src/lib/db.ts`). PGLite in dev when unset. | Yes (URL name, and **the global pool won't work on Workers**, §4.3) |
| Migrations | `netlify/database/migrations/*.sql`, applied **by Netlify** right before publish. Netlify keeps its own record of applied files. `scripts/migrate.mjs` skips on Netlify. | Yes |
| Rate limits | `rate_limits` table. Client IP from `x-nf-client-connection-ip` (`src/lib/rate-limit.ts`). | Yes (header) |
| Link previews | `node:http`/`node:https` with a guarded DNS `lookup` that blocks private addresses (`src/lib/link-preview.server.ts`) | No, but **won't run on Workers** (§4.6) |
| Images | Raster bytes in the Postgres `images` table, served by `/i/<id>` with immutable caching | No |
| Analytics | One `page_events` row per beacon (`/api/e`) | No |
| Security headers | Request middleware in `src/start.ts` (CSP, HSTS, etc.) | No |
| Static headers | `netlify.toml` `[[headers]]` for `/emoji/*` | Yes |
| Email | Resend over HTTP; off in production until a domain is verified (`src/lib/mail.server.ts`) | No |
| Secrets | `IMPRINT_SESSION_SECRET`, `IMPRINT_PASSCODE_PEPPER`, `IMPRINT_EMAIL_KEY`, `RESEND_API_KEY`, `IMPRINT_MAIL_FROM` | Stored in Netlify |
| Planned jobs | Account-deletion erase (`usernames.md` §7) and subscription lapses (`payments.md` §11) were planned as Netlify Scheduled Functions | Yes (planned) |
| Deploys | `npx netlify-cli deploy --build --prod` by hand | Yes |
| Old URLs | Printed QR codes encode `imprint-qr.netlify.app/...` | **Forever** |

**Conclusion:** the Netlify coupling is small and easy to find. The real work is:
- the database client
- the link-preview fetcher
- the migration runner
- the CI/CD pipeline we never had

---

## 2. Target architecture

```
                 Cloudflare (registrar + DNS + edge)
 identicuz.com ─────────┐
 studio.identicuz.com ──┴─► Firewall / bot rules / rate limiting / Turnstile
                            │
                            ├─► identicuz.com/* (everything the app doesn't claim)
                            │     Worker "identicuz-site" (separate repo, plans/landing.md)
                            │      ├─ Static Assets (prerendered marketing pages)
                            │      └─ D1 (waitlist) + Turnstile
                            │
                            └─► studio.identicuz.com/*
                                identicuz.com/l/* /c/* /i/* /h/* /@* /api/qr /api/vcard/* /api/e
                                  Worker "identicuz" (TanStack Start; fetch + scheduled + queue handlers)
                                   ├─ Hyperdrive ─► Neon Postgres (our account; production branch)
                                   ├─ Cache API (images /i/<id>)
                                   ├─ R2 (images, once moved; nightly backups)
                                   ├─ Queues (Stripe webhook follow-ups, email)
                                   ├─ Cron Triggers (deletion erase, lapse checks, cleanup)
                                   └─ Analytics Engine (page events, once moved)
 Outside services: Stripe · Resend · Sentry · external uptime monitor · Google Web Risk

 staging.identicuz.com / studio.staging.identicuz.com ─► Workers "identicuz-site" + "identicuz", env=staging (same path split)
                                                    ─► Neon "staging" branch (schema + seed data)
 PR preview URLs (versions of the staging Worker) ─► staging database

 imprint-qr.netlify.app ─► Netlify redirect-only site ─► 301 to identicuz.com / studio.identicuz.com, forever
```

**Two Workers share `identicuz.com`.** The marketing website is its own project and deploy (`plans/landing.md`). Cloudflare sends each request to the **most specific matching route**, so the app Worker claims its public paths and the website gets everything else:

| Route | Worker |
|---|---|
| `studio.identicuz.com/*` | `identicuz` (app) |
| `identicuz.com/l/*`, `/c/*`, `/i/*`, `/h/*` | `identicuz` |
| `identicuz.com/api/qr`, `/api/vcard/*`, `/api/e` | `identicuz` |
| `identicuz.com/@*` (usernames, decided: `plans/landing.md` D4) | `identicuz` |
| `identicuz.com/_app/*`, `/_serverFn/*`, `/flags/*`, `/emoji/*` | `identicuz`. A public page's scripts, styles, server calls, flags and emoji. Without these it loads broken. |
| `identicuz.com/*` | `identicuz-site` (website) |
| `www.identicuz.com/*` | redirect rule: 301 to `identicuz.com` |

- **Usernames are `/@name`** (decided 2026-11-03), so no Service Binding or shared slug list is needed between the two Workers. Bare single-segment paths always belong to the website.
- **The website can launch before this plan's phase 4.** Until the app moves, `identicuz.com/*` is all website, and its "Open the Studio" links point at `imprint-qr.netlify.app` (one env var, `STUDIO_URL`).

### 2.1 Environments

| | Local | PR preview | Staging | Production |
|---|---|---|---|---|
| Runtime | `vite dev` with the Cloudflare Vite plugin (workerd, the same runtime as production) | Version of the staging Worker on a preview URL | Worker `env.staging` | Worker (top-level env) |
| URL | `localhost:8080` | `pr-<n>-identicuz-staging.<account>.workers.dev` | `staging.identicuz.com` (website + app paths), `studio.staging.identicuz.com` | `identicuz.com` (website + app paths), `studio.identicuz.com` |
| Database | Local Postgres in Docker, or a personal Neon dev branch | Staging branch (§6.3) | Neon `staging` branch: schema + seed data, **no production data** | Neon `production` branch |
| Stripe | Test mode + `stripe listen` | Test mode | Test mode (test clocks) | Live mode |
| Email | Console mode (already built) | Console or Resend test | Resend, real inbox allowlist | Resend, live domain |
| Who can open it | You | Cloudflare Access (you) | Cloudflare Access (you + testers) | Public |
| Search engines | — | `noindex` | `noindex` + Access | Indexed: website pages and public pages; the studio stays out of search results |

**Rules:**
- **Production data never leaves production.** It holds passcode hashes and encrypted emails. Staging and previews use seeded fake data. Debugging with real data happens through a short-lived Neon branch with restricted access, deleted afterwards.
- **Each environment has its own secrets.** No secret is shared between staging and production, especially the pepper, the email key, the session secret and Stripe keys.
- **Staging matches production:** same runtime, same Cloudflare products, same migrations, same build steps. Only the bindings, secrets and data differ.

---

## 3. One platform piece per capability

| Capability | Now | Target | When to move |
|---|---|---|---|
| Compute | Netlify Functions (AWS Lambda) | Cloudflare Workers (Paid) | Cutover (§11 phase 4) |
| Database | Netlify Database | **Neon, our own account, Launch plan**, reached through Hyperdrive | §11 phase 2, before the host move |
| Database connections | `pg` Pool per instance | Hyperdrive (pooling at the edge) + one `pg` Client per request | Cutover |
| Migrations | Netlify-applied | `scripts/migrate.mjs` run by CI, with locks and safety checks (§5) | Phase 2 |
| Images | Postgres `bytea` | Unchanged at launch, plus Cache API in front. Move bytes to **R2** later, keeping `/i/<id>` URLs. | When images pass ~1 GB or slow DB backups |
| Analytics | `page_events` rows | Unchanged at launch, plus a 90-day raw retention job. Move to **Workers Analytics Engine** (or a queue → rollups) later. | When `page_events` passes ~5M rows or ~2 GB |
| Rate limits | Postgres `rate_limits` | Keep for the logic tied to accounts (login attempts per account). Add **firewall rate-limiting rules** at the edge for floods. | Edge rules at cutover |
| Bot checks | — | **Turnstile** on account creation, recovery, checkout creation, and username checks | With payments phase 3 |
| Scheduled jobs | (planned on Netlify) | **Cron Triggers** on the same Worker (§4.8) | Cutover; jobs built after it |
| Background work | — | **Queues** (webhook follow-ups, email sends, retries) | With billing |
| Durable workflows | — | **Workflows**, if a multi-day flow needs it (e.g. trial → lapse → offline → erase) | Optional |
| Email | Resend (off in prod) | Resend; SPF/DKIM/DMARC records in Cloudflare DNS | Domain purchase |
| Payments | — | Stripe (Checkout, Billing, Portal, Tax, Radar) | `payments.md` |
| Errors | — | **Sentry** (`@sentry/cloudflare` on the server, `@sentry/react` in the browser) | Phase 1 |
| Logs | Netlify function logs | Workers Logs (structured JSON, sampled on busy routes) | Cutover |
| Uptime | — | External monitor (outside Cloudflare) on the scan path, the studio, and the Netlify redirector | Phase 1 |
| Backups | Netlify/Neon restore window | Neon restore window **plus** encrypted nightly `pg_dump` to an R2 bucket (§8.2) | Phase 2 |
| Domain/DNS | — | **Cloudflare Registrar** (at-cost, locked, auto-renew), DNSSEC | Phase 0 |
| Staging protection | Netlify draft protection | **Cloudflare Access** (free up to 50 users) | Phase 3 |
| Future: custom domains for users | — | **Cloudflare for SaaS** (100 hostnames included, then $0.10 each) | If a paid tier offers it |
| Future: real-time (live stats, collaboration) | — | **Durable Objects** | If built |
| Future: heavy media / PDFs / video | — | **Cloudflare Containers**, or one small outside service | If built |
| Future: AI features | — | Model API over `fetch`, optionally through AI Gateway (caching, rate limits, cost logs) | If built |

**Rule:** a new provider is added only for a capability Cloudflare/Neon can't cover. It always sits behind one small module in `src/lib/` (like `mail.server.ts`), so it can be swapped out.

---

## 4. Code changes for Cloudflare Workers

Each change below also keeps working on Netlify until cutover, unless noted.

### 4.1 Build: Cloudflare Vite plugin
- Replace `nitro({ preset: "netlify" })` with `@cloudflare/vite-plugin` (`cloudflare({ viteEnvironment: { name: "ssr" } })`, placed before `tanstackStart()`).
  - This is the officially documented TanStack Start → Workers path.
  - `vite dev` then runs server code in **workerd**, the same runtime as production. That's the main parity win.
- Remove `nitro` and `@netlify/database` after cutover.
- The environment (staging/production) is chosen at build time, through `CLOUDFLARE_ENV`. CI builds each environment from the same commit (§6).
- Check at implementation time:
  - the current TanStack Start "Hosting → Cloudflare" docs
  - that `@tanstack/react-start ~1.168` matches the plugin's expectations; upgrade TanStack Start to 1.x stable first if needed.

### 4.2 `wrangler.jsonc` (sketch)
```jsonc
{
  "name": "identicuz",
  "main": "src/server.ts",                       // custom entry: fetch + scheduled + queue (§4.8)
  "compatibility_date": "2026-10-30",
  "compatibility_flags": ["nodejs_compat"],
  "placement": { "mode": "smart" },              // run near Neon, not near the visitor (§4.3)
  "observability": { "enabled": true, "head_sampling_rate": 1 },
  "limits": { "cpu_ms": 30000 },
  "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<production config id>" }],
  "routes": [
    { "pattern": "studio.identicuz.com", "custom_domain": true },
    // identicuz.com itself belongs to the website Worker (identicuz-site);
    // the app only claims its public paths there (§2).
    { "pattern": "identicuz.com/l/*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/c/*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/i/*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/h/*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/@*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/api/qr", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/api/vcard/*", "zone_name": "identicuz.com" },
    { "pattern": "identicuz.com/api/e", "zone_name": "identicuz.com" }
  ],
  "triggers": { "crons": ["15 3 * * *", "*/15 * * * *"] },
  "vars": { "PUBLIC_SITE_URL": "https://identicuz.com", "STUDIO_ORIGIN": "https://studio.identicuz.com" },
  "env": {
    "staging": {
      "hyperdrive": [{ "binding": "HYPERDRIVE", "id": "<staging config id>" }],
      "routes": [
        { "pattern": "studio.staging.identicuz.com", "custom_domain": true },
        { "pattern": "staging.identicuz.com/l/*", "zone_name": "identicuz.com" }
        // …the same app paths as production, under staging.identicuz.com
      ],
      "vars": { "PUBLIC_SITE_URL": "https://staging.identicuz.com", "STUDIO_ORIGIN": "https://studio.staging.identicuz.com" }
    }
  }
}
```
- The website has its own `wrangler.jsonc` in its own repo: `identicuz.com` (custom domain), the D1 waitlist binding, the Turnstile secret, `STUDIO_URL`. A **new app path on `identicuz.com` needs a route here**, or the website Worker answers it with a 404.
- Secrets are never put in this file. They're set with `wrangler secret put <NAME> [--env staging]`.
- Bindings are per environment and aren't inherited. Every binding has to be repeated under `env.staging`.

### 4.3 Database client: `src/lib/db.ts`
- **Problem:** Workers don't allow sockets to be shared across requests. The global `pg` Pool on `globalThis` would fail ("Cannot perform I/O on behalf of a different request").
- **Fix:**
  - One `pg` `Client` per request, connected through `env.HYPERDRIVE.connectionString`. Hyperdrive does the pooling, so connecting is cheap.
  - Hold the client in a request scope (`AsyncLocalStorage`, available with `nodejs_compat`), set up by a request middleware in `src/start.ts`.
  - Close it with `ctx.waitUntil(client.end())`.
  - `getSql()` and `withTransaction()` keep their signatures, so no caller changes.
  - Type parsers (int8 → number, date → string) stay as they are.
- **Hyperdrive caching: turn it OFF** (`--caching-disabled`). Hyperdrive caches read queries for 60 s by default. That would break:
  - `session_version` checks after "sign out every device"
  - username availability and holds
  - the pending-deletion and suspended states
  - the "never serve the old owner's page" rule in `usernames.md` §4

  If cached reads are wanted later, use a **second** Hyperdrive config, only for clearly safe reads.
- Hyperdrive points at Neon's **direct** (not pooled) endpoint. Migrations also use the direct endpoint.
- **Placement:** keep Neon in one region (see open decision D1). Use Smart Placement, or an explicit placement hint for that region, so database round trips stay short.
- `node-postgres` must be ≥ 8.16.3 (it's 8.16.3 now; keep it there or higher).
- **PGLite:** stays for the Node test runner. Dev on workerd uses a real Postgres (Docker, or a Neon dev branch through Hyperdrive's local connection string). Open decision D3.

### 4.4 Config: `src/lib/env.server.ts`
- `readEnv` stays the single gate for config. Add a Workers source: the `env` from `cloudflare:workers`, or `process.env` (with `nodejs_compat`, recent compatibility dates fill it in).
- Drop the `Netlify.env` branch after cutover.
- **Move `VITE_PUBLIC_SITE_URL` to runtime config** (`PUBLIC_SITE_URL`), and send it to the client through the root loader.
  - Vite bakes `VITE_*` values into the bundle.
  - At runtime, the only build difference between staging and production is then the Cloudflare environment.
- `isProduction()` must be right on Workers: outside production, mail falls back to the console and `DEV_DNS_ACCEPT` can skip the company-name DNS check (`plans/reserved_usernames.md` §5). Never set `DEV_DNS_ACCEPT` on staging or production.
- `isProduction()` should also read an explicit `APP_ENV` (`development | preview | staging | production`) rather than relying only on `NODE_ENV`. Staging is a production build but must not behave like production in emails or Stripe mode.

### 4.5 Client IP: `src/lib/rate-limit.ts`
- Read `cf-connecting-ip` first, keep `x-nf-client-connection-ip` until cutover, then remove it.
- Never trust `x-forwarded-for` as sent by the client.

### 4.6 Link previews: `src/lib/link-preview.server.ts`
- `node:http`/`node:https` with a custom DNS `lookup` doesn't run on Workers. Rewrite on `fetch`:
  - `redirect: "manual"`, at most 3 hops, and every hop's URL re-checked (scheme, port, host)
  - IP literals and blocked ranges still refused by `isBlockedAddress` (already unit-tested)
  - the existing 4 s timeout and byte cap kept
- Workers can't reach a private network (we have none), so the DNS-rebinding risk the guarded lookup covers mostly goes away. The URL checks still stay.
- Keep the existing tests and add redirect-chain tests.

### 4.7 Migrations directory
- Move `netlify/database/migrations/` → `db/migrations/`. Netlify auto-applies anything left in its folder.
- Update:
  - the `import.meta.glob` in `src/lib/db.ts`
  - `hasGlobbedMigrations` in `vite.config.ts`
  - `scripts/migrate.mjs`
  - the comment in `src/lib/username.ts`
  - the paths named in `plans/payments.md` and `plans/usernames.md`
- This happens in phase 2 (§11), the moment our runner takes over.
- **Numbering:** applied files are 0002–0009 and 0012. `payments.md` reserves 0010/0011.
  - Our runner applies by name, so 0010 after 0012 would work. But it reads badly, and order matters if they touch the same tables.
  - **Recommendation:** new migrations start at **0013**. Billing becomes `0013_billing.sql`, admin `0014_admin.sql`. Update `payments.md` when billing starts.
  - **Update 2026-11-03:** `0015_username_format.sql` and `0016_org_claims.sql` were written first (`plans/reserved_usernames.md`). Netlify keeps its own record of applied files, and we haven't confirmed it applies a lower number added later, so billing becomes **`0017_billing.sql`** and admin **`0018_admin.sql`**. 0013/0014 stay unused.

### 4.8 Custom server entry: `src/server.ts`
- Wraps `@tanstack/react-start/server-entry` and exports:
  - `fetch`: the app
  - `scheduled(controller, env, ctx)`: dispatches on `controller.cron`
    - `15 3 * * *` (daily 03:15 UTC): account-deletion erase (`usernames.md` §7), lapse to offline after the grace period (`payments.md` §5), expired username holds, expired `pending_signups`, `rate_limits` cleanup, `page_events` older than 90 days → daily rollups.
    - `*/15 * * * *`: subscription warning emails (3 days before offline, on the day), retry stuck queue items.
  - `queue(batch, env, ctx)`: Stripe webhook follow-ups and email sends, with retries and a dead-letter queue.
- Every job is **idempotent** and safe to run twice, and logs a summary line.
- Jobs live in `src/lib/jobs/*.ts` as plain functions, unit-testable and runnable from a script against a branch.

### 4.9 Caching
- Responses a Worker generates are **not** cached by Cloudflare's CDN automatically.
  - `/i/<id>`: wrap with the Cache API (`caches.default`). Images are immutable by id, so cache hits never touch Postgres.
  - `/@username`, `/h/<code>`, studio, `/api/*`: send `Cache-Control: no-store` / `private`, and **never** add cache rules for them (`usernames.md` §4).
  - `/l/<id>`, `/c/<id>`: uncached at launch. If needed later, cache briefly with explicit purge on save, delete and lapse.
- The website's prerendered pages are Workers Static Assets: cached at the edge and free to serve.
- Static assets (hashed) are served free by Workers Static Assets. Move the `netlify.toml` `/emoji/*` header to a `_headers` file in the assets directory.

### 4.10 Two hosts, one app Worker (and the website beside it)
- Follow `payments.md` §8:
  - a request middleware routes by `Host`, and 301s a route requested on the wrong host
  - the `__Host-` cookie lives only on the studio host
- On `identicuz.com`, the app only ever sees its own paths (§2), so a studio path requested there 301s to `studio.identicuz.com`, and anything else is the website's.
- Do this in phase 3 so staging proves it.

### 4.11 Stripe on Workers (for `payments.md` phase 3)
- Use `stripe` with `Stripe.createFetchHttpClient()`.
- Verify webhooks with `constructEventAsync` + `Stripe.createSubtleCryptoProvider()`. The sync Node version doesn't work on Workers.
- The webhook handler:
  - verifies the signature
  - records `stripe_events` (idempotency)
  - does the small database update
  - returns 2xx fast
  - hands slow work (emails, admin alerts) to a Queue
- Stripe retries failed webhooks for days, so a short outage loses nothing.

---

## 5. Database and migration practices

### 5.1 Migration runner (`scripts/migrate.mjs`) upgrades
- **One runner at a time:** `pg_advisory_lock` around the whole run, so two CI jobs can't migrate the same database at once.
- **Safe timeouts:** `SET lock_timeout = '5s'` and `SET statement_timeout = '60s'` per migration. A migration waiting on a busy table fails fast instead of freezing the site.
- **Non-transactional migrations:** a first-line marker `-- migrate:no-transaction` for statements that can't run in a transaction (`CREATE INDEX CONCURRENTLY`).
- **`--dry-run`:** lists pending files. CI prints it in the PR.
- **`--check`:** exits non-zero if the database has applied files that are missing from the repo (drift).
- **Destructive-statement guard:**
  - CI fails a migration containing `DROP COLUMN|DROP TABLE|RENAME|ALTER ... TYPE|SET NOT NULL` unless its filename contains `_contract_`.
  - It also needs the PR label `breaking-migration`.
- **Recorded data:** keep the `_migrations` table, and add `checksum` and `applied_by` (CI run id). A changed already-applied file is an error.

### 5.2 Expand → migrate → contract (always)
1. **Expand:** add new columns/tables, nullable or with defaults. Deploy code that writes both shapes.
2. **Migrate data:** backfill in batches, in a job or a separate migration.
3. **Contract:** drop the old column in a **later** deploy, once no running code reads it.

- Every migration must work with **both** the currently deployed code and the new code. That's what makes code rollback safe (§6.5).
- Prefer `ADD CONSTRAINT ... NOT VALID`, then `VALIDATE CONSTRAINT`, on large tables. Create indexes `CONCURRENTLY`.

### 5.3 Testing migrations
- In CI, every PR that touches `db/migrations/` gets a **throwaway Neon branch** from staging:
  - run `migrate` → run it again (must be a no-op) → run the integration tests against it
  - then delete the branch
- Staging gets migrations only after merge. Production gets them only in the production deploy job, after a fresh restore point (§6.4).

### 5.4 Data retention (ties into the privacy policy)
- `page_events`: raw rows for 90 days, daily rollups after that (cron §4.8).
- `security_events`, `admin_actions`: keep per policy (suggest 1 year, then delete).
- **Erasure promise** (`usernames.md` §2): "fully erased within **N** days".
  - N = Neon restore window (7 days on Launch) + off-provider backup retention (§8.2, 30 days) + 7-day grace.
  - With those numbers, **N = 44**. Put the real number in the privacy policy.

---

## 6. CI/CD pipelines (GitHub Actions)

### 6.1 Repository rules
- `main` is protected:
  - PRs only
  - required status checks (§6.2)
  - linear history (squash merge)
  - no force pushes
- Small PRs, trunk-based. Feature flags (env or `entitlements.ts`) hide unfinished work instead of long-lived branches.
- GitHub secret scanning + push protection on. Dependabot (or Renovate) weekly, grouped, with security updates immediately.
- **GitHub Environments:**
  - `staging`: no approval
  - `production`: requires your approval and is limited to `main`. Even solo, the click is a deliberate checkpoint.
- **CI secrets live in Environments,** never in the repo:
  - `CLOUDFLARE_API_TOKEN`: scoped to Workers + this account only
  - `CLOUDFLARE_ACCOUNT_ID`
  - `NEON_API_KEY`
  - `NEON_PROJECT_ID`
  - `DATABASE_URL_DIRECT` (per environment, for migrations)
  - `SENTRY_AUTH_TOKEN`
  - `BACKUP_AGE_PUBLIC_KEY`

  App secrets (pepper, email key, session secret, Stripe, Resend) are set in Cloudflare with `wrangler secret put`, **not** stored in GitHub.
- **Node 22 in CI** (same as today). `node --test scripts/` breaks on Node 24. CI runs Linux, so the two Windows-only symlink failures don't apply there.

### 6.2 `ci.yml`: every PR and every push to `main`
1. `npm ci` (with cache)
2. `npm run typecheck`
3. `npm run lint`, `prettier --check .`
4. `npm test` (unit), `npm run check:auth`
5. **Build** for staging (`CLOUDFLARE_ENV=staging vite build`) + a bundle-size report against `main`
6. **Migration check:** only if `db/migrations/**` changed: §5.1 guard, throwaway Neon branch, migrate twice, integration tests, delete the branch
7. **Integration tests** (new `tests/integration/`) against a Postgres service container:
   - accounts
   - unlock + `session_version`
   - rate limits
   - creations save + revision conflict
   - deletion job
   - Stripe webhook replay
8. **E2E smoke** (Playwright, Chromium on Linux) against `vite preview`/`wrangler dev`:
   - create account → save page → open `/l/<id>` → QR download → unlock on a fresh context
9. `npm audit --audit-level=high`. Optionally an Aikido scan.
10. **Preview deploy:** PRs only, from the same repo.
    - `wrangler versions upload --env staging --preview-alias pr-<n>`
    - comment the preview URL on the PR
    - the URL sits behind Cloudflare Access

`concurrency: ci-${{ github.ref }}` with `cancel-in-progress: true`.

### 6.3 Preview databases
- **PRs without schema changes:** the preview uses the staging database. That's safe because staging data is seed data.
- **PRs with schema changes:** CI proves the migration on a throwaway branch (§5.3). The clickable preview runs on staging after merge.
- **Not doing:** one Neon branch + one Hyperdrive config per PR. It's possible, but too much moving machinery for a solo project. Revisit with a team.

### 6.4 `deploy.yml`: on push to `main` (after `ci.yml` passes)
```
build (staging + production, same commit)
 → staging:    migrate (staging branch) → wrangler deploy --env staging → smoke tests on staging
 → production: [approval] → Neon restore point "pre-<sha>" → migrate (production, expand-only)
               → wrangler versions upload → wrangler versions deploy (100%; gradual later)
               → smoke tests on production → tag release v<date>-<sha> → Sentry release + source maps
 on smoke failure → wrangler rollback (code) + alert; schema stays (expand-only, §5.2)
```
- `concurrency: deploy-production` (never two at once, never cancelled mid-run).
- **Smoke tests** (`scripts/smoke.mjs`, read-only, against a dedicated smoke account):
  - `/c/<smoke id>` and `/l/<smoke id>` → 200 with expected content
  - `/i/<smoke image>` → 200 image
  - `/api/e` → 204
  - studio unlock page → 200
  - `/api/qr` → PNG
  - wrong-host 301
  - security headers present
  - Stripe webhook route rejects an unsigned request
- **Gradual rollout:** once there's real traffic, deploy 10% → watch errors for 10 minutes → 100% (`wrangler versions deploy`).
  - Only safe because of the expand/contract rule: two code versions run at once against one schema.

### 6.5 Rollback playbook
- **Bad code:** `wrangler rollback` (instant) or re-deploy the previous tag. The schema is compatible by rule.
- **Bad data migration:**
  - restore the `pre-<sha>` point into a new branch
  - compare
  - repair forward with a new migration
  - restore the whole branch only as a last resort: it loses writes made after the restore point
- **Bad secret:** `wrangler secret put` the previous value from the password manager.

### 6.6 `nightly.yml`: scheduled
- 02:00 UTC: **off-provider backup** (§8.2).
- Weekly: **restore test.** Restore the latest dump into a throwaway Neon branch, run sanity queries (row counts, latest `created_at`), delete it, and post the result.
- Weekly: dependency PRs (Dependabot), `npm audit` report.
- Daily: an external link check on the Netlify redirector (§10). It must answer 301 with the right `Location`.

### 6.7 Releases
- Tag every production deploy. Keep `CHANGELOG.md` short ("what users notice").
- Sentry release per tag, with source maps uploaded in CI and **not** served publicly.

---

## 7. Security practices

### 7.1 Accounts and access
- Two-factor login (hardware key or passkey where offered) on: Cloudflare, Neon, GitHub, Stripe, Resend, Sentry, Netlify, the registrar (Cloudflare), and your email account (it's the recovery path for all of them).
- Each API token is scoped to one job and one environment. Rotate yearly, and immediately if leaked.
- Cloudflare: Super Administrator stays with you. Any future collaborator gets a scoped role.
- Admin console (`payments.md` §7): allowlist + passkey/step-up **plus** a Cloudflare Access policy on `studio.identicuz.com/admin*` as an outer layer.

### 7.2 Edge
- Domain:
  - DNSSEC on
  - CAA records limited to Cloudflare's certificate authorities
  - registrar lock, auto-renew, contact email on a domain you don't depend on
- SSL/TLS: Full (strict), minimum TLS 1.2, Always Use HTTPS. **HSTS preload** once stable (`usernames.md` §5). `includeSubDomains` already ships from `src/start.ts`.
- Firewall:
  - managed ruleset on
  - rate-limiting rules for `/api/e`, unlock, recovery, account creation, username check, checkout creation
  - challenge rules for obvious bad bots

  The Postgres `enforceLimit` logic stays as the per-account layer.
- Turnstile on account creation, recovery start, checkout creation.
- Email: SPF, DKIM (Resend), DMARC `p=quarantine` → `p=reject` once clean.

### 7.3 Abuse and Safe Browsing
**Risk:** one user's phishing link can get the domain flagged, and every user's page gets a red browser warning.

**Mitigations:**
- Check every saved link against **Google Web Risk** (commercial use needs Web Risk, not the free Safe Browsing API). Block known-bad links, and re-check links in a daily cron.
- "Report this page" on public pages → admin queue → one-click suspend (`payments.md` §7).
- Register the domain in **Google Search Console** to get security-issue alerts and to request reviews.
- Open decision D2: serve user pages from a separate domain.

### 7.4 Secrets in code and logs
- Never log passcodes, recovery keys, emails, Stripe secrets or full IPs.
- Logs are structured JSON with a request id. Sentry `beforeSend` strips request bodies and cookies.
- `.dev.vars` (local secrets for Wrangler) goes in `.gitignore`.

---

## 8. Reliability practices

### 8.1 Secrets that are effectively data
- `IMPRINT_PASSCODE_PEPPER`, `IMPRINT_EMAIL_KEY`, and later the Stripe webhook secret and backup decryption key: keep an **offline copy** in a password manager vault, plus a sealed second copy (printed or on a separate device).
- **Rotation rules:**
  - `IMPRINT_SESSION_SECRET`: rotating is safe; it only signs everyone out.
  - Pepper and email key: never rotate without a planned re-key migration.
- At cutover, the production values move **as-is** from Netlify to Cloudflare. If they changed, every passcode would stop working and every stored email would become unreadable.

### 8.2 Backups (the 3-2-1 idea)
- **Neon:** Launch plan restore window 7 days. Scale goes up to 30 days if we upgrade.
- **Off-provider:**
  - nightly `pg_dump -Fc` via the direct endpoint
  - encrypted with `age` to a public key whose private half is offline
  - uploaded to an R2 bucket with a **bucket lock** (objects can't be deleted early)
- **Retention:** 7 daily + 4 weekly, so nothing older than 30 days. That matches the erasure promise (§5.4). Longer retention means a longer N in the privacy policy.
- **Weekly automated restore test** (§6.6). Untested backups don't count.

### 8.3 Monitoring and alerts
- **External uptime monitor** (not on Cloudflare, so it still works when Cloudflare is down), every 1 minute:
  - `identicuz.com/c/<smoke id>`, `studio.identicuz.com`, `imprint-qr.netlify.app/c/<smoke id>` (must 301)
  - `identicuz.com/api/e` (204)
- **Sentry:** alert on a new issue, and on an error-rate spike after a deploy.
- **Cloudflare notifications:** Worker error-rate spikes, usage-based billing thresholds, SSL/DNS changes.
- **Neon:** compute and storage usage alerts. Set an **autoscaling maximum** (e.g. 2 CU) to cap costs.
- **Stripe:** failed-webhook alerts (dashboard + email).
- **Job heartbeats:** each cron job pings the uptime monitor's heartbeat URL. If a daily job doesn't run, you hear about it.

### 8.4 Incident runbook (`plans/runbook.md`, written in phase 5)
- **Site down:**
  - check the uptime monitor and status.cloudflare.com / neonstatus.com
  - `wrangler tail`
  - roll back if a deploy is involved
- **Database down:** pages fail closed with a friendly "temporarily unavailable" (never someone else's page). Stripe webhooks retry on their own.
- **Domain flagged by Safe Browsing:** suspend the offending page, then request a review in Search Console.
- **Leaked secret:** the rotation steps per secret, and who must be told.
- **Data loss:** restore point, then off-provider dump, with the exact commands.

### 8.5 Performance budgets
- Public page server response p95 < 300 ms from the database's continent. Smart Placement keeps queries short.
- Each public page load:
  - at most 3 database queries
  - zero for `/i/<id>` on a cache hit
  - beacons never block rendering (already true)
- Studio JS bundle size is tracked in CI (§6.2 step 5).

---

## 9. How this fits the feature plans

| Feature / plan item | Infra impact |
|---|---|
| Domain + host split + 301s (`payments.md` §8, phase 1) | **This plan's cutover (phase 4).** The app takes `studio.identicuz.com` and its public paths on `identicuz.com` (§2). Netlify becomes the redirector (§10). |
| Marketing website (`plans/landing.md`) | A second Worker, `identicuz-site`, with Static Assets and a small D1 database. Its own repo and CI. Can go live as soon as the domain exists, before phase 4. |
| Three plans, yearly prices (`payments.md` §5.1) | Six Stripe Prices by lookup key; no infra change. |
| Email on in production (`payments.md` §1) | Resend domain verification through Cloudflare DNS records. Works on Workers (HTTP API). |
| Stripe Checkout, webhook, Portal, Tax (`payments.md` §5) | §4.11. Webhook on `studio.identicuz.com/api/stripe/webhook`; follow-ups through Queues. Built and tested on staging in test mode. |
| Card-fingerprint trial limit, checkout rate limit | Firewall rate rule + Turnstile + existing `enforceLimit` |
| Lapse: grace → offline → warnings → erase (`payments.md` §5, phase 5) | Cron Triggers (§4.8). Pages that are offline send `no-store`. |
| Pay-to-publish drafts in localStorage/IndexedDB (`payments.md` §3) | Client-only. **Note:** local drafts and device backups are tied to the origin, so anything saved only on `imprint-qr.netlify.app` doesn't follow users to `studio.identicuz.com` (§11 phase 4). |
| Admin console (`payments.md` §7) | Cloudflare Access on `/admin*` as an outer layer. `IMPRINT_ADMIN_IDS` as a Worker secret. |
| Home page `/@username`, `/h/<code>` (`usernames.md` phase 1) | Never cached (§4.9). Hyperdrive caching off (§4.3). |
| Account deletion + scheduled erase (`usernames.md` phase 2) | Cron Trigger instead of Netlify Scheduled Functions. Erasure window N from §5.4. |
| Passkeys (security phase B, `payments.md` phase 8) | **Choose `rpID = "identicuz.com"`** so passkeys work on `studio.identicuz.com` and any future subdomain. Never use a `*.workers.dev` or `netlify.app` rpID in production. |
| Selling released usernames, Stripe Connect (`usernames.md` phases 4–5) | No new infrastructure. Queues for payout and transfer timers (72 h cooling-off). |
| Analytics growth | Retention cron now. Analytics Engine when `page_events` passes ~5M rows. |
| Images growth | Cache API now. R2 later, with `/i/<id>` unchanged. |
| Custom domains for users (possible paid tier) | Cloudflare for SaaS. Plan the tier price around $0.10/hostname/month beyond 100. |
| Live collaboration / live stats (possible) | Durable Objects (WebSockets) |
| `src/lib/multiplayer` (P2P WebRTC scaffold, not used by any route) | Leave unused, or delete. Needs a signaling Durable Object if ever used. |

---

## 10. Netlify's permanent role: the redirector

Printed codes encode `imprint-qr.netlify.app/...`, and that address can never move. So:

- **Replace the app with a redirect-only deploy** (a separate tiny repo folder, `legacy-redirect/`, with only `_redirects`):
  ```
  /c/*        https://identicuz.com/c/:splat        301!
  /l/*        https://identicuz.com/l/:splat        301!
  /i/*        https://identicuz.com/i/:splat        301!
  /api/qr     https://identicuz.com/api/qr          301!
  /api/vcard/*  https://identicuz.com/api/vcard/:splat  301!
  /api/e      https://identicuz.com/api/e           308!
  /*          https://studio.identicuz.com/:splat   301!
  ```
  - Query strings carry over, so QR-source tracking keeps working.
  - `308` keeps POST beacons from old open tabs working.
  - The final rule sends the studio, `/library` and `/recover` to the studio host.
- **Keep it on a paid Netlify plan (Personal, $9/mo), not Free.**
  - Free teams are paused when credits run out.
  - Netlify's community forum has many 2026 reports of Free teams paused despite unused credits.
  - A paused redirector means every old printed code stops working.
- Monitor it (§8.3). Keep the Netlify account's 2FA and billing card current.
- After cutover is verified and one restore window has passed, delete the Netlify Database (it's then only a stale copy). Remove the app's Netlify environment variables and secrets.

---

## 11. Rollout phases

Size: S ≈ a session or two, M ≈ several, L ≈ a week+. Each phase ends deployable and reversible.

### Phase 0: you (accounts and purchases)
- Buy **identicuz.com** on Cloudflare Registrar (planned for the week of 2026-11-03): auto-renew, longest term you're comfortable with, registrar lock, DNSSEC.
- Cloudflare account: 2FA, Workers Paid ($5/mo), billing notifications.
- Neon account: Launch plan, 2FA. Pick the region (decision D1).
- Sentry and an uptime-monitor account. Google Search Console and Bing Webmaster Tools for identicuz.com (the website needs them from day one).
- On the new zone, review Cloudflare's **AI crawler** setting (it can block AI crawlers by default). Allow the search and answer bots the website wants to be cited by (`plans/landing.md` §7.1).
- Put the production pepper, email key and session secret from Netlify into the password manager, with a second offline copy (§8.1).
- (Already in `payments.md` phase 0: Stripe test mode, Resend, legal check.)

### Phase 1: CI and decoupling, still on Netlify (M)
- `ci.yml` (§6.2, steps 1–9; no preview deploys yet). Branch protection on `main`.
- §4.4 (`readEnv` + `APP_ENV` + runtime `PUBLIC_SITE_URL`), §4.5 (client IP), §4.6 (fetch-based link previews).
- §4.3 refactor: request-scoped database client. On Netlify it can still use a per-request client against Neon's **pooled** endpoint.
- §5.1 runner upgrades (lock, timeouts, dry-run, check, guard, checksum).
- Sentry. Uptime monitor on the current site.
- **Done when:** CI is green and required, and Netlify production behaves exactly as before.

### Phase 2: the database moves to our Neon, still on Netlify (S–M)
- **Find out how to export from Netlify Database.** Its docs don't cover export.
  - Check the Netlify Database tooling/CLI pages and ask Netlify support for a dump-capable connection string.
  - Data is small, so a short maintenance window is fine.
- Create the Neon project (production branch + staging branch), with the region from D1.
- Move the migrations folder (§4.7). Seed `_migrations` in the new database with the applied names (`0002`–`0009`, `0012`), after confirming the schema matches with a schema-only dump diff.
- **Cutover:**
  1. Set the app read-only for writes (a `MAINTENANCE_WRITES=off` flag; public pages keep serving).
  2. `pg_dump` → `pg_restore`.
  3. Compare row counts per table.
  4. Set Netlify `DATABASE_URL` to Neon (`db.ts` already prefers it).
  5. Deploy; smoke test; lift the flag.
- Nightly backup job (§6.6, §8.2) and the restore test on.
- **Rollback:** unset `DATABASE_URL` → back on Netlify Database. Writes made in between are lost, so keep the window short and decide quickly.
- **Done when:** production runs on our Neon for a week, the backups restore, and migrations run from CI.

### Phase 3: Cloudflare staging (M–L)
- §4.1, §4.2, §4.8, §4.9, §4.10. Hyperdrive config for staging with caching off.
- `staging.identicuz.com` and `studio.staging.identicuz.com` behind Cloudflare Access. Seed script for staging data.
- `deploy.yml` staging half, plus preview deploys (§6.2 step 10).
- Full checks on staging:
  - the CI suite
  - Playwright on real staging, mobile + desktop (Edge locally per memory, Chromium in CI)
  - a crude load check: e.g. 50 req/s on `/l/<id>` for 2 minutes; p95 within budget, no DB connection errors
  - cron jobs run with `wrangler dev --test-scheduled`
- **Done when:** staging has passed every check for a week of normal use. This includes billing work built in test mode, if `payments.md` phase 3 runs in parallel.

### Phase 4: production cutover to Cloudflare (S, with a planned window)
**Go/no-go checklist:**
- [ ] Production secrets in Cloudflare are byte-identical to Netlify's (pepper, email key, session secret)
- [ ] Hyperdrive production config: direct endpoint, caching off
- [ ] Firewall/rate/bot rules on. Turnstile keys set. HSTS (not preload yet).
- [ ] Resend domain verified (SPF/DKIM/DMARC)
- [ ] Uptime checks and Sentry pointing at the new hosts
- [ ] Redirector deploy ready (§10) and tested on a Netlify draft URL
- [ ] Users warned (banner on the old site): "We're moving to identicuz.com. Make sure your pages are saved (not only on this device)."

**Steps:**
1. `wrangler deploy` production (identicuz.com is new, so there's no DNS switch-over risk).
2. Run the smoke tests.
3. Deploy the Netlify redirector.
4. Check that old QR paths 301 correctly.

**Afterwards:**
- Everyone unlocks again on `studio.identicuz.com` (cookies are per host).
- Old sessions on the Netlify domain end. That's expected.

**Rollback:** re-deploy the last Netlify app build (still on our Neon, so no data is lost) and point people back. This works because the database is the same in both.

**Done when:** a week in production with no Sentry regressions. Then turn on gradual deploys, and HSTS preload after a month.

### Phase 5: hardening (S–M, then ongoing)
- Runbook (§8.4), restore-test results reviewed, Web Risk link checks + report flow, Analytics Engine and R2 when their triggers hit.
- Remove Netlify code paths, the `@netlify/database` dependency, `netlify.toml`, Nitro.
- Delete the Netlify Database after the retention window. Update `memory` notes and `README`.

### Order against the other plans
| Order | Infra | `payments.md` / `usernames.md` |
|---|---|---|
| Now | Phase 0, phase 1 | Payments phase 2 (recovery key at sign-up, lock screen, admin foundation) can run in parallel. It's app code. The website (`plans/landing.md`) is built and launched in parallel too; it doesn't wait for any phase here. |
| Next | Phase 2 | Usernames phases 1–2 code can be built; the erase job targets Cron Triggers |
| Then | Phase 3 | Payments phase 3 (billing core) built and tested **on Cloudflare staging** in Stripe test mode |
| Then | Phase 4 = payments phase 1 (domain, hosts, 301s, email on, rebrand) | Stripe go-live needs the public domain and policies, so it comes after phase 4 |
| After | Phase 5 | Payments phases 4–9. Then the plan features, in this order: MCP (`mcp.md`), username selling, custom pages and AI mascot (`ai_mascot(not_started).md`), **playable ads last** |

**Rules:**
- Don't go live with billing before phase 4. Webhook URLs, customer emails and receipts should carry the final domain from the first real charge.
- Don't print "codes for life" on the final domain before phase 4.

---

## 12. Costs on Cloudflare when Identicuz is public

Prices checked 2026-10-30 (sources below). USD, before tax, monthly unless noted.

### 12.1 Fixed costs
| Item | Cost | Notes |
|---|---|---|
| Cloudflare Workers Paid | **$5.00** | Includes 10M requests and 30M CPU-ms. Hyperdrive unlimited on Paid. No bandwidth fees. Needed for production: the Free plan's 10 ms CPU limit is too low for page rendering. |
| Cloudflare zone plan | **$0** (Free) → **$20** (Pro, yearly; $25 monthly) | Start Free. Move to Pro when traffic is real (better bot handling, more rules, image optimization). Business ($200) only if attacks demand it. |
| Domain identicuz.com | **~$11/year** (~$0.90/mo) | Cloudflare Registrar sells at cost; .com price follows the registry. |
| Netlify redirector | **$9** (Personal) | Kept off the Free plan on purpose (§10) |
| Cloudflare Access | $0 | Free for up to 50 users (staging, previews, admin layer) |
| GitHub | $0 | The private-repo free allowance (2,000 Actions minutes) covers this pipeline. Expect ~600–1,000 min/mo. |
| Staging | ~$1–3 | Shares the Workers plan. Neon staging compute scales to zero when idle. |
| Website Worker + D1 | ~$0 | Shares the Workers plan. Static asset requests are free; the waitlist's D1 use fits the included allowance. |

### 12.2 Usage scenarios

**Assumptions:**
- Each public page view ≈ 3 Worker requests (page, beacon, ~1 image).
- Each active user ≈ 200 studio requests/month.
- ~10 ms average CPU per request.
- Workers Logs sampled on busy routes.
- Images on Postgres until scenario C, R2 after.
- Analytics on Postgres with 90-day retention, Analytics Engine at D.
- Neon on Launch ($0.106/CU-hour, $0.35/GB-month, restore history $0.20/GB-month), autoscaling 0.25–2 CU.

| | **A. Launch** | **B. Growing** | **C. Established** | **D. Large** |
|---|---|---|---|---|
| Paying users | 200 | 2,000 | 20,000 | 100,000 |
| Public page views / mo | 100k | 1M | 10M | 50M |
| Worker requests / mo | ~0.34M | ~3.4M | ~34M | ~170M |
| Workers (base + overage) | $5 | $5 | ~$18 | ~$86 |
| Workers Logs (sampled) | $0 | $0 | ~$2 | ~$10 |
| Analytics Engine | — | — | — | ~$10 |
| R2 (images + backups) | $0 | $0 | ~$1 | ~$7 |
| Queues | $0 | $0 | ~$0 | ~$1 |
| Zone plan | $0 | $20 | $20 | $20 |
| Domain (monthly share) | $1 | $1 | $1 | $1 |
| **Cloudflare subtotal** | **~$6** | **~$26** | **~$42** | **~$135** |
| Neon (compute + storage + restore) | ~$9 | ~$30 | ~$65 | ~$135 (~$270 on Scale for the SLA) |
| Netlify redirector | $9 | $9 | $9 | $9 |
| Resend (email) | $0 | ~$20 | ~$90 | ~$90–$160 |
| Sentry | $0 | $0 | ~$26 | ~$26–$80 |
| Uptime monitor | $0 | $0 | ~$10 | ~$20 |
| Google Web Risk | ~$0 (free allowance) | ~$0 | small | small |
| **Total infrastructure** | **≈ $24/mo** | **≈ $85/mo** | **≈ $240/mo** | **≈ $430–$700/mo** |
| Subscription revenue, floor (everyone on Creator monthly, $6.99) | $1,398 | $13,980 | $139,800 | $699,000 |
| Infra as % of that floor | ~2% | ~0.6% | ~0.2% | ~0.1% |

Pro ($12.99) and Abundance ($65.99) subscribers only raise revenue; Abundance also adds AI mascot costs (`ai_mascot(not_started).md` §10), mostly paid by the creator's own key.

**How the Workers numbers work** (scenario C):
- 34M requests − 10M included = 24M × $0.30/M = $7.20
- 340M CPU-ms − 30M included = 310M × $0.02/M = $6.20
- plus the $5 base

**Not in Cloudflare, but bigger than all of the above: Stripe fees** (US cards; international cards and currency conversion add more):
- Per renewal, at 2.9% + $0.30 + Billing 0.7% + Tax 0.5%:
  - Creator $6.99: ≈ **$0.59 (≈ 8%)**
  - Pro $12.99: ≈ **$0.83 (≈ 6%)**
  - Abundance $65.99: ≈ **$3.01 (≈ 5%)**
  - Creator yearly $69.90: ≈ **$3.17 (≈ 5%)**. Yearly plans pay the fixed $0.30 once instead of 12 times.
- $1 trial: ≈ **$0.34 (≈ 34%)**. The $1 trial barely covers its own fee.
- Each dispute: ~$15. See `payments.md` §5 for prevention.
- At scenario B (all Creator monthly) that's ≈ $1,200/mo in Stripe fees against ≈ $85 of infrastructure.

### 12.3 Things that move the bill, and the guardrails
- **Bot floods:** requests blocked by firewall/rate rules never reach the Worker and aren't billed as Worker requests. Keep the edge rules on (§7.2).
- **Workers Logs on everything:** at scenario D, unsampled logs alone would be ~$90/mo. Sample busy routes (`/api/e`, `/i/*`).
  - **Workers Logs pricing changes on 2026-12-01** (moves to Cloudflare Observability pricing). Re-check then.
- **Analytics in Postgres:** at 10M views/mo, raw events add ~3 GB/month. The 90-day retention cron keeps this flat; Analytics Engine removes it.
- **Images in Postgres:** inflate backups and storage at $0.35/GB vs R2 at $0.015/GB. Move at scenario C.
- **Neon compute** is the largest line: an always-on database costs ~$19/mo at 0.25 CU and ~$77/mo at 1 CU. Cap the autoscaling maximum, and keep queries indexed (`EXPLAIN` new queries in PRs).
- **Cloudflare for SaaS** (if users get custom domains): $0.10 per hostname/month beyond 100. Price the tier accordingly.
- **Set billing alerts:** Cloudflare usage notifications, a Neon usage alert, Stripe monthly report.

---

## 13. Open decisions

| # | Decision | Recommendation |
|---|---|---|
| D1 | Neon region (where the data lives) | Where most paying users will be. US: `aws-us-east-1`/`us-east-2`. EU-first: `aws-eu-central-1` (simpler GDPR story). Hard to change later, so decide before phase 2. |
| D2 | Serve user pages from a separate domain (e.g. `identicuz.page`) so a Safe Browsing flag can't hit the studio or the marketing website (which now shares `identicuz.com`, so this matters more for SEO) | Not at launch; Web Risk checks + reporting first. Revisit if abuse shows up. Decide before printing many codes, because codes encode the public domain. |
| D3 | Local dev runtime: workerd + real Postgres, or keep the PGLite fallback (and the app-builder preview hooks in `vite.config.ts`) | workerd + Docker Postgres or a Neon dev branch for dev. PGLite only for Node unit tests. Drop the app-builder hooks if that preview environment is no longer used. |
| D4 | Billing migration numbers | `0017_billing.sql`, `0018_admin.sql` (§4.7; 0015/0016 are usernames and company names) |
| D5 | Passkey `rpID` | `identicuz.com` (§9) |
| D8 | Username URLs | **Decided: `/@name`** (`plans/landing.md` D4). One route for the app, no clash with the website's SEO pages. |
| D6 | When to move to the Cloudflare Pro zone plan | At the first sign of bot or abuse traffic, or scenario B, whichever comes first |
| D7 | Neon Scale plan (uptime SLA, 30-day restore window) | When revenue makes ~2× compute price trivial (around scenario C/D) |

---

## Verification (each phase)
- `npm run typecheck`, `npm test`, `npm run lint`, `npm run check:auth`. In CI also: integration, E2E smoke, migration checks.
- **Phase 2:**
  - row counts match per table
  - an unlock with an existing passcode works (proves the pepper)
  - an existing stored email decrypts (proves the email key)
  - a backup restores into a branch
- **Phase 3:**
  - every route on staging, both hosts, the wrong-host 301
  - cron jobs with `--test-scheduled`
  - Stripe webhook replayed twice changes nothing
  - Hyperdrive caching confirmed off: sign out all devices → the old cookie fails immediately
- **Phase 4:**
  - the smoke script on production
  - old `imprint-qr.netlify.app/c/<id>?…` → 301 to `identicuz.com/c/<id>?…`
  - security headers
  - `/@username` and `/h/<code>` answers carry `no-store`
  - uptime checks green for 24 h
- Before/after screenshots on mobile and desktop (Edge via Playwright locally).

## Sources (checked 2026-10-30)
- Cloudflare Workers pricing (Workers, Logs, KV, Queues, Durable Objects, Hyperdrive, Workflows, R2, Containers): https://developers.cloudflare.com/workers/platform/pricing/
- Workers limits (128 MB memory, CPU up to 5 min, 64 MiB size): https://developers.cloudflare.com/workers/platform/limits/
- R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Analytics Engine pricing: https://developers.cloudflare.com/analytics/analytics-engine/pricing
- Hyperdrive + node-postgres (Client per request, `nodejs_compat`, pg ≥ 8.16.3): https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/
- Versions, gradual deployments, preview URLs: https://developers.cloudflare.com/workers/versions-and-deployments/
- Cloudflare zone plans (Free / Pro $20–25 / Business $200–250): https://www.cloudflare.com/plans/
- Cloudflare for SaaS pricing: https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/
- TanStack Start on Workers: https://tanstack.com/start/latest/docs/framework/react/guide/hosting
- Neon pricing (Launch $0.106/CU-h, storage $0.35/GB-mo, 7-day window): https://neon.com/pricing
- Netlify pricing (Personal $9 / 1,000 credits): https://www.netlify.com/pricing/
- Netlify Database migrations and backups: https://docs.netlify.com/build/data-and-storage/netlify-database/migrations/ and https://docs.netlify.com/build/data-and-storage/netlify-database/backup-and-recovery/
- Netlify Free-plan pauses (community reports, 2026): https://answers.netlify.com/t/free-plan-renewed-to-300-300-credits-but-team-site-remains-paused/170585
- Not re-checked here (re-check before relying on them): Stripe fees (2.9% + 30¢, Billing 0.7%, Tax 0.5%), Resend tiers, Sentry tiers, Google Web Risk pricing, .com registry price.
