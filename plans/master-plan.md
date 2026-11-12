# Master plan: domain, hosting, usernames, account security, payments, admin and AI as one system

## Context

**Written 26 Oct 2026** against `main` at `6a2e705`. **Revised 31 Oct 2026** against `main` at `7369bc8`:
- the name is now **identicuz** (lowercase)
- hosting moves from Netlify to Cloudflare (`plans/infrastructure.md`)
- the migration ledger is renumbered, because `0012_creation_revision.sql` shipped
- `plans/mcp.md` and `plans/ai_mascot(not_started).md` are slotted into the build order
- **Later the same day:** today's data is all test data. It is **not migrated**, and there are no redirects from `imprint-qr.netlify.app` (D17). Uploaded images move out of Postgres into **Cloudflare R2** object storage (D18, migration `0013`).

- **Revised 5 Nov 2026, against the `cloudflare-port` branch. Where this list differs from anything below, this list wins:**
  - The Cloudflare account is the one that owns identicuz.com (`deciphered.enigma@gmail.com`).
  - **Netlify stays up** on its free plan with the old version; it isn't deleted after 2C (changes D17). The code has no Netlify paths left. Still no redirects, no data copied, and fresh production secrets.
  - **Two Workers share identicuz.com**, as in `plans/infrastructure.md` §2: the landing page (`identicuz-site`) and the app. Until the landing page deploys, the app answers the whole domain and sends `/` to the studio.
  - **Usernames live at `/@name`**, not `/name` (`plans/landing.md` D4). Read section 5 and phase 3 with that in mind.
  - Staging is `staging.identicuz.com` + `studio.staging.identicuz.com`, not `*.workers.dev`.
  - **Host routing runs in the Worker entry** (`src/server.ts`, `src/lib/hosts.ts`), not in request middleware. Hosted paths also need a route in `wrangler.jsonc`.
  - The app's files are served from `/_app/` rather than `/assets/`, because the landing page has its own `/assets/`.
  - Migrations already written took 0015–0018, so section 3's ledger is renumbered. **Migration numbers elsewhere in this file are the old ones: section 3 wins.**

Phases 2A and 2B, and the Cloudflare parts of phase 1, are built on that branch. None of the other phases are built yet.

This plan merges and supersedes, where they conflict:
- `plans/account-security.md`
- `plans/usernames.md`
- `plans/payments.md`

Those three stay as background reading. When they disagree with this file, this file wins. Section 13 lists every change.

These three are **companion plans**. They hold the detail for their area, and this file decides the order and anything shared (phases, migration numbers, names, env vars). Section 14 says how each one fits.
- `plans/infrastructure.md`: Cloudflare, Neon, CI/CD, backups and costs
- `plans/mcp.md`: people's own AI building their pages
- `plans/ai_mascot(not_started).md`: an AI assistant on public pages

**What you asked for:**
- One build order in which every feature fits the others, and nothing that already works breaks.
- Usernames in the URL (`identicuz.com/cozimo`), permanent QR codes, account deletion and name holds: **built now**.
- **Username monetization deferred.** Selling names, transfers between users and auctions are not built. The tables, states and rules they will need are built now, so adding them later is an addition, not a rewrite (section 11).
- Payments: a $1 / 7-day trial, then $5.99/mo, through Stripe directly.
- The passcode login kept.
- Admin and always-free accounts.

**Name: identicuz, always lowercase (identicuz.com).**
- Chosen 31 Oct 2026. It replaces Lyynki and Gnarkly.
- `identicuz.com` was unregistered per Verisign RDAP on 31 Oct 2026. Decision D1 (section 2) still needs a trademark check before buying.
- The brand is one constant and the domain is two environment variables, so changing them later is cheap until phase 2 ships.
- Where something can't be lowercase, write it in capitals, never mixed case. Example: the card statement descriptor `IDENTICUZ`.

**What is already built** (verified in code):
- 16-character passcode, peppered HMAC, 7-day `__Host-` session cookie, `session_version` sign-out of every device
- step-up (`src/lib/step-up.server.ts`)
- recovery key (`src/lib/account-security.ts`)
- security events
- optional encrypted email, off in production until Resend is set up
- `withTransaction` (`src/lib/db.ts`)
- the entitlements gate (`src/lib/entitlements.ts`, which always returns FREE today)
- manual save with a `revision` conflict check, device backups and the onboarding tour (`7369bc8`)
- migrations `0002`–`0009` and `0012_creation_revision` (applied on the Netlify test site; `0010` and `0011` were never used)
- images (link covers, logos, page photos, banners) stored as `bytea` in the Postgres `images` table, at most 600 KB each, served by `/i/<id>`

---

## 1. Ground rules every phase keeps

These are the invariants. A change that breaks one of them is a bug, even if its tests pass.

1. **The library id is the identity.** Nothing keys on the username, passcode, email, billing email, Stripe ids or the domain. Stripe stores the library id; we store the Stripe customer id against it.

2. **Internal identifiers are never rebranded.** Only user-visible text changes with the brand. These stay exactly as they are, forever:
   - **Hash labels.** `"imprint-passcode"`, `"imprint-recovery"`, `"imprint-email"`, `"imprint-email-recovery"` and `"imprint-email-code"` are in `src/lib/library.ts` and `src/lib/account-email.ts`. Changing one locks out every account, exactly like losing the pepper.
   - **Environment variable names:** `IMPRINT_PASSCODE_PEPPER`, `IMPRINT_SESSION_SECRET`, `IMPRINT_EMAIL_KEY`, `IMPRINT_MAIL_FROM`. New variables also use the `IMPRINT_` prefix, so there is one naming rule. This covers the companion plans' new names: `IMPRINT_PUBLIC_SITE_URL`, `IMPRINT_STUDIO_URL`, `IMPRINT_APP_ENV`, `IMPRINT_CF_PURGE_TOKEN`, `IMPRINT_BYOK_WRAP_PUBLIC` / `_PRIVATE`. Third-party names keep their vendor's convention (`STRIPE_*`, `RESEND_API_KEY`, `SENTRY_*`), and Cloudflare bindings are uppercase nouns (`HYPERDRIVE`, `IMAGES`, `OAUTH_KV`).
   - The cookie name `__Host-imprint_session`, rate-limit key names, `security_events` kinds and the database table names.

3. **Secrets never change once real accounts exist** (from phase 2C on).
   - Changing `IMPRINT_PASSCODE_PEPPER` locks everyone out.
   - Changing `IMPRINT_SESSION_SECRET` signs everyone out.
   - Changing `IMPRINT_EMAIL_KEY` makes stored emails unreadable.
   - Keep a copy of each in your password manager.

4. **A clean start on Cloudflare, then one database and one set of secrets forever.** (This replaces "one Netlify site forever".)
   - Everything on Netlify today is test data (D17). It isn't copied. The Neon production database starts empty, and the production secrets are **generated fresh** at 2C.
   - From 2C on, the Neon database (in our own account), the R2 image bucket and the production secrets are permanent. A later host change carries them across unchanged.
   - The Netlify site and Netlify Database are deleted after 2C. Nothing redirects from `imprint-qr.netlify.app`, so test QR codes printed before launch stop working.

5. **One live check.** Every public read goes through the `library_access` view (section 4):
   - pages, `/username`, `/h/<code>`
   - contact downloads, images, analytics events

   A new reason for a page to be offline is then a change in one place. When the MCP plan adds a per-page `published` flag, a page is public only when its account is `live` **and** the page is `published`. That check lives in one SQL helper next to the view, never in route code.

6. **One entitlement gate.** What a plan allows comes only from `entitlementsFor(access)`. Choices a plan doesn't allow are kept but ignored when shown, never deleted.

7. **Printed things are forever,** from the first code printed on `identicuz.com`:
   - `/l/<id>`, `/c/<id>` and `/h/<code>` never change meaning.
   - Codes are never reused.
   - Image URLs (`/i/<id>`) never change, even if the storage behind them does.

8. **Migrations are append-only, with one ledger** (section 3). An applied migration can't be edited, so every migration is tested against PGlite with all the earlier ones applied. **Check the ledger before creating any migration file**, on any machine. `0012_creation_revision` was created outside the ledger and collided with it.

9. **Money and ownership changes are all-or-nothing.** They run in `withTransaction`. Webhooks are idempotent and verified by signature.

10. **Account changes follow a fixed ladder:**
    - **Sensitive actions** need step-up: replacing the passcode, recovery key, email, passkeys, deletion, admin actions.
    - **High-value actions** respect the 72-hour `value_frozen_until` after a recovery.
    - **Every change** writes a `security_events` row, plus an email when an address is verified.

11. **Admins never see or set secrets, and never sign in as a user.** Every admin action is logged twice: in `admin_actions`, and in the user's own `security_events`.

12. **Contact pages are never indexed and never get username addresses.** They hold phone numbers and emails.

---

## 2. Decisions

"Recommended" means this plan assumes that answer. Change it before the phase it affects.

| # | Decision | Answer in this plan | Status | Affects |
|---|---|---|---|---|
| D1 | Final domain | **identicuz.com** (name chosen 31 Oct 2026). Before buying, run a trademark search for "identicuz" and close spellings ("identicus", "identikuz") in Canada, the US and the EU, classes 9 and 42. | **Name decided; trademark check yours, before phase 0's purchase** | Everything from phase 2 on |
| D2 | Sign-up order | **Account first, pay to publish** (section 5). Changed from payments.md, which took payment before creating the account. | Recommended | Phases 5–6 |
| D3 | Username monetization | **Deferred.** Build the rails only (section 11). | **Decided by you** | Phase 3 |
| D4 | Hold back short names for later sale | **No (decided by you, 11 Nov 2026).** New names stay **3–30** characters, as built on 3 Nov. Short names are not held back by length. Common words, brands and company names are reserved instead (`src/lib/username.ts`, `plans/protected-names.md`). | **Decided by you** | Phase 3 |
| D5 | When a deleted account's 90-day name hold ends | **The name stays held** until monetization is decided. Freeing held names later is a one-line data change. Taking back names given away free is impossible. | Recommended | Phase 4 |
| D6 | Accounts that exist on paywall launch day | **`legacy`: their pages stay live with no charge.** Payments.md says they're yours or test accounts; phase 1 counts them to confirm. | Recommended | Phase 6 |
| D7 | Accounts that never pay | Erased after **30 days without use** (no unlock or save), after a 7-day deletion notice. Their username is released straight away, since it was never public. | Recommended | Phase 6 |
| D8 | Grace after a subscription ends | **14 days** with pages live, then offline. Erased 90 days after going offline, through the normal deletion flow. | From payments.md | Phase 6 |
| D9 | One trial per card | **Deferred.** Version 1 allows one trial per account. Enforcing it after checkout means ending a trial early, which is a surprise charge, and surprise charges cause disputes. Hashed card fingerprints are logged to measure abuse first. | Recommended | Phase 5 |
| D10 | What "suspended" means | Pages offline and the studio read-only. **Login still works**, so the owner can see their data, delete the account or reach billing. Payments.md blocked login; this is changed. | Recommended | Phase 3 |
| D11 | Search indexing of user pages | Home pages (`/username`) are **indexable by default**, with a "Hide from search engines" toggle. `/l/`, `/h/` and `/c/` are never indexed separately. | Recommended | Phase 3 |
| D12 | AI crawlers | Allow AI search and answer bots everywhere. Allow AI training bots on marketing pages only. | Recommended | Phase 2 |
| D13 | Hosting | **Cloudflare Workers + Hyperdrive, with the database on our own Neon account** (`plans/infrastructure.md`). Netlify is deleted after 2C (D17). | **Decided by you** | Phases 1–2 |
| D14 | Name of the "never subscribed" account state | **`unpaid`**, renamed from `draft`. "Draft" already means unsaved page edits in the studio (`drafts.ts`, `local-drafts.ts`), and the MCP plan adds `creation_drafts`. One word must not mean two things in the same code. | Recommended | Phases 3, 5 |
| D15 | Neon region (where the data lives) | Where most paying users will be. North America first: `aws-us-east-2`. This is infrastructure.md D1. | **Yours, before infrastructure phase 2** | Hard to change later |
| D16 | Raw analytics retention | **13 months** of raw `page_events`. The studio shows at most 90 days today; 13 months leaves room for a yearly view without rollup tables. Move to Analytics Engine when infrastructure §3's trigger hits. | Recommended | Phase 4 job |
| D17 | Today's Netlify data | **Test data, thrown away.** No database export, no redirector, no password-manager transition, no "count real accounts" step. D6's `legacy` rule still runs in `0016`, but at launch it should only match your own accounts. | **Decided by you** (31 Oct 2026) | Phases 1, 2A–2C, 6 |
| D18 | Where image bytes live | **Cloudflare R2** (S3-compatible object storage), bucket bound to the Worker as `IMAGES`. Postgres keeps one metadata row per image. `/i/<id>` URLs stay as they are, served by the Worker. Built in 2B, so production never stores bytes in Postgres. Details in infrastructure §4.12. | **Decided by you** (31 Oct 2026) | 2B, 3, 4 |

**Why D2 changed (account first, then pay to publish).**

Payments.md took the card first and created the account afterwards. That design needed four extra pieces:
- a `pending_signups` table
- a username reservation held during checkout
- drafts saved in localStorage and IndexedDB to survive the Stripe redirect
- a "finish setup" email for people who paid and closed the tab

It also creates the riskiest state possible: **money taken, with no account to attach it to.**

The studio already creates the account (username + passcode) at the first save (`createAccount`, used in `claim-username.tsx`). With account first, the flow becomes:
- Building and saving stays as it is.
- **Publish** opens Stripe Checkout for the account that already exists (`client_reference_id = library id`).
- The page is saved on the server before the redirect, so nothing has to be rescued afterwards.
- The username is already owned, so there's no reservation race.
- The passcode and recovery key are already saved before any card is entered.

What account-first costs:
- **Free accounts can hold usernames.** Reserved words, protected names and D7 limit this, and `createAccount` is already rate-limited.
- **Stripe card testers** need an account first, which is extra friction for them, not a gap.

---

## 3. Migration ledger (the only numbering that counts)

This replaces the numbers in every other plan: usernames.md 0010/0011, payments.md 0010/0011, account-security.md 0010_passkeys, infrastructure.md "0013 billing / 0014 admin", mcp.md "starting at 0015" and the mascot plan's "next free".

**Already written:** `0002`–`0009`, `0012_creation_revision`, `0015_username_format`, `0016_org_claims`, `0017_bento_layout`, `0018_image_storage`. **`0010`, `0011`, `0013` and `0014` are retired, never to be used**, so the history reads in order. The Neon databases start empty (D17), and CI applies every file from `0002` up, so the Netlify test database's history doesn't carry over.

| # | File | Phase | Contents |
|---|---|---|---|
| 0018 | `0018_image_storage.sql` (written) | 2B | `images`: `bytes` becomes nullable (later dropped by a `_contract_` migration), and gains `size_bytes integer`, `sha256 text` and `stored_in text not null default 'db' check (stored_in in ('db','r2'))`. New rows on Cloudflare are `r2`, with the bytes in the R2 bucket under `img/<id>` (D18, infrastructure §4.12). |
| 0019 | `0019_usernames_and_states.sql` | 3 | username registry, history, codes, Home page, account states, `library_access` view (first version), reports, admin audit log, new `security_events` kinds, `page_events.entry`, clear `rate_limits` |
| 0020 | `0020_billing.sql` | 5 | subscriptions, Stripe events, billing notices, `plan_override`, `trial_used_at`, `app_settings` with the paywall switch off, `library_access` view (billing version) |
| 0021 | `0021_paywall_on.sql` | 6 | **Data only:** existing accounts become `legacy`, then the paywall switch turns on |
| 0022 | `0022_passkeys.sql` | 7 | `libraries.webauthn_user_id`, `passkeys` |
| 0023 | `0023_drafts_and_versions.sql` | MCP A | `creations.published`, `creation_drafts`, `creation_versions` (mcp.md §5) |
| 0024 | `0024_mcp.sql` | MCP B | `mcp_calls` (mcp.md §5) |
| 0025+ | mascot tables | Mascot M1+ | `ai_provider_keys`, `assistants`, `mascot_assets`, usage, transcripts, campaigns (mascot plan §11) |
| next free | `drop_libraries_username` | after phase 3 is stable | Copy any name the old code wrote during the rollout, then drop `libraries.username`. A `_contract_` migration under infrastructure §5.1's guard. |

**Rules:**
- **Numbers follow merge order.** If a phase ships out of the order above (MCP A could be built early, for example), it takes the next free number, and this table is updated in the same change. The ledger fixes contents and order; a number is only final once it merges.
- Each migration gets a PGlite test that applies 0002 to itself and checks backfills.
- Before any phase that ships a migration, run a read-only check of production data (each phase lists its own).
- From infrastructure phase 2 on, migrations live in `db/migrations/` and CI applies them (infrastructure §4.7, §5). Netlify no longer applies anything.

---

## 4. The account state model

One SQL view decides whether an account's pages are public, and the TypeScript reads its answer. Nothing else computes "is this live".

**`library_access(library_id, state, live)`, version 1 (migration 0014):**
- `deleting` when `erase_after` is set
- `suspended` when `suspended_at` is set
- `active` otherwise
- `live` = `state in ('active', 'grace')`

**Version 2 (migration 0015)** uses `create or replace view` with the same columns in the same order. States are checked in this order:
1. `deleting`: `erase_after` is set
2. `suspended`: `suspended_at` is set
3. `active`: `plan_override` is `comp` or `legacy`
4. `active`: the paywall switch in `app_settings` isn't `on`. Today's behaviour, everyone live, continues until launch day.
5. `active`: the subscription status is `trialing`, `active` or `past_due`
6. `grace`: the subscription ended less than 14 days ago
7. `lapsed`: there is a subscription row, it ended 14+ days ago
8. `unpaid`: none of the above (never subscribed; D14)

| State | Public pages, `/username`, `/h/`, images, vCard | Analytics | Studio | Login |
|---|---|---|---|---|
| active | live | recorded | full (past_due also shows a "Fix your card" banner) | yes |
| grace | live | recorded | full, plus a "Resubscribe, your pages go offline on <date>" banner | yes |
| unpaid | 404 | not recorded | build and save; Publish opens checkout | yes |
| lapsed | 404 (`noindex`, `no-store`) | not recorded | read-only, plus Resubscribe | yes |
| suspended | 404 | not recorded | read-only, with the reason shown | yes |
| deleting | 404 | not recorded | only "Cancel deletion" | yes |

**Rules:**
- **Images (`/i/<id>`)** refuse only `deleting` and `suspended` accounts. Otherwise a lapsed or unpaid owner's own studio shows broken images. Image ids are random and the pages around them are already offline, so this hides nothing.
- **`getSession`** returns `{ libraryId, username, expiresAt, state }`. A new `requireActiveSession()` guards every action that changes data. It allows the write in `active`, `grace` and `unpaid`, and refuses it otherwise. The exceptions are listed per phase: cancel deletion, billing, and requesting deletion.
- **`entitlementsFor(access)`** becomes a pure function of the state and plan. It is fed from the view by a small `getAccess(sql, libraryId)` helper. Its three callers in `src/lib/creations.functions.ts` (lines 174, 302 and 383) already have the library id. A new field `publish: boolean` is true only in `active` and `grace`.
- **Tests:** one table-driven test covers every combination of `erase_after`, `suspended_at`, `plan_override`, the paywall switch and each Stripe status. It runs against PGlite with time moved forward.

---

## 5. Hosts and URLs

| Host | Serves |
|---|---|
| **identicuz.com** (apex) | `/` landing, `/pricing`, `/terms`, `/privacy`, `/refunds`, `/billing` (no login), `/<username>`, `/h/<code>`, `/l/<id>`, `/c/<id>`, `/api/e`, `/api/vcard/<id>`, `robots.txt`, `sitemap.xml` |
| **studio.identicuz.com** | `/` studio, `/library`, `/recover`, `/admin`, `/billing/return`, `/api/stripe/webhook`, `/api/stats/<id>`, later `/mcp` and `/oauth/*` (mcp.md) |
| **both** (never redirected) | `/i/<id>`, `/api/qr`, the server-function endpoint (TanStack Start's `/_serverFn/…` prefix; confirm it in the build output), `/assets/*`, `/emoji/*`, `/favicon.svg`, `/manifest.webmanifest` |
| **imprint-qr.netlify.app** | The test site. Kept as it is until 2C, then deleted. No redirects (D17). |

Both hosts are served by **one Cloudflare Worker** with two custom domains (infrastructure §4.2). Scheduled jobs run inside that Worker as Cron Triggers, so there is no `/api/jobs/run` endpoint (phase 4).

**Why "both" exists:**
- `/i/` sends `Cross-Origin-Resource-Policy: same-origin`, and the studio loads images by relative `/i/<id>` paths. QR logos are drawn on a canvas that must stay same-origin.
- Public pages and the studio both call server functions.
- Redirecting any of these breaks images, QR export or saving.

**How hosts are enforced:**
- A pure function `routeHost({ host, path, method })` in a new `src/lib/hosts.ts`. It's unit-tested and called first in the `requestMiddleware` list in `src/start.ts`.
- It redirects with 301, but **only for GET and HEAD**. A POST to the wrong host passes through and fails normally. Browsers turn a redirected POST into a GET, and Stripe doesn't follow redirects at all.
- The root `/` exists on both hosts. The index route renders the landing page or the studio depending on the host. The host is decided on the server, so server rendering and hydration agree.
- **Single-host mode:** when the host variables are unset (local dev, PR previews, and staging on `*.workers.dev` before the domain exists), nothing redirects and every route works on one host.
- **Studio responses** carry `X-Robots-Tag: noindex`, set in the same middleware.

**Session and login:**
- The unlock form exists **only on the studio host**. The `__Host-` cookie is then only ever set there.
- Public pages never receive the cookie. Mutating server functions called on the apex fail as "locked", because there is no cookie.
- Password managers keep one entry, under `studio.identicuz.com`.
- The landing page's "Log in" is a link to the studio, never a second form.

**Configuration:**
- **Runtime variables, not `VITE_*`.** Vite bakes `VITE_*` values into the bundle, but staging and production are built from the same commit (infrastructure §4.4). So:
  - `IMPRINT_PUBLIC_SITE_URL` (apex) replaces `VITE_PUBLIC_SITE_URL`. It's used for QR codes and public links.
  - New `IMPRINT_STUDIO_URL` is used for email links (`/recover`), Stripe return URLs and the passkey origin.
  - Both are read on the server through `readEnv`, and reach the client through the root loader.
  - `VITE_PUBLIC_SITE_URL` stays as a fallback while the Netlify test site still deploys, then is removed.
- `src/lib/mail.server.ts` currently builds every link from the public URL. It gets an explicit studio base URL.

**Brand:**
- A new `src/lib/brand.ts` exports `BRAND_NAME` (and the short descriptor).
- Every user-visible "Imprint" reads from it, about 40 places. Examples:
  - `__root.tsx` `APP_NAME`
  - page titles
  - `public-page.tsx` "Powered by"
  - email subjects in `email.functions.ts` and `security-events.server.ts`
  - `.txt` key files in `page-status.tsx`
- Ground rule 2 lists what is **not** renamed.

---

## 6. Build order

Phase 2 is split in three, because the hosting move (`plans/infrastructure.md`, "infra" below) happens in steps. Anywhere else in this file, **"phase 2" means 2C**, the day the domain goes live.

| Phase | What | Needs | Migration | Running cost while in this phase |
|---|---|---|---|---|
| **0** | **You:** D1 trademark check; Cloudflare, Neon, GitHub, Sentry and uptime accounts (all free); Stripe test mode and Resend (free). **Buy the domain only when 2C is close.** | — | — | $0 until the domain (~$11/yr) |
| **1** | Hardening that needs no domain: noindex fixes, recovery key at sign-up, lock-screen polish, the brand module, IP hashing. **Plus infra phase 1:** CI, `readEnv` + `IMPRINT_APP_ENV` + runtime site URL, `cf-connecting-ip`, `fetch`-based link previews, a request-scoped database client, migration-runner upgrades, Sentry, uptime monitor. | — | — | $0 (still on Netlify, as today) |
| **2A** | **Infra phase 2:** create our own Neon project (production + staging branches, **empty**), move migrations to `db/migrations/` and run them from CI, nightly backups. Netlify keeps its own test database until 2C; nothing is copied (D17). | 1 | — | $0 (Neon Free) |
| **2B** | **Infra phase 3:** Cloudflare staging on a free `*.workers.dev` address in single-host mode, behind Cloudflare Access. **Images on R2** (D18, migration 0013). Full test pass. | 2A | 0013 | $0 (Workers Free, R2 free tier); $5/mo early only if the free 10 ms CPU limit blocks testing |
| **2C** | **Domain move = infra phase 4, the production launch on Cloudflare:** buy the domain, production Worker on `identicuz.com` + `studio.identicuz.com`, fresh production secrets, host split, email on, rebrand, robots and sitemap. Then delete the Netlify site. | 0, 2B | — | ~$5/mo (Workers Paid) + domain |
| **3** | Usernames: registry, `/username` Home pages, `/h/<code>` QR codes, look-alike checks, live view on every public read, reports and takedown, admin foundation. Infra phase 5 hardening runs alongside. | 2C | 0014 | same |
| **4** | Account deletion: 7-day grace, the scheduled job (a Cron Trigger), erase, 90-day name hold, image cache purge | 3 | — | same |
| **5** | Billing core with the paywall **off**: checkout, webhook, portal, `/billing`, billing email as recovery email, admin billing tools. Built and tested on staging in Stripe test mode (that can start during 2B). | 4 | 0015 | same; Stripe charges only per payment |
| **6** | Paid launch: paywall, landing and pricing, legal pages, lapse handling, unpaid-account expiry, paywall switch on | 5 | 0016 | ≈ $6–15/mo at launch scale (infrastructure §12) |
| **7** | Passkeys; admins then require one | 2C (domain final) | 0017 | same |
| **MCP A** | Drafts, versions, restore and the `published` flag, a page service layer, block registry scaffolding (mcp.md §7). Useful without AI. | 1 | 0018 (next free when merged) | — |
| **MCP B–D** | OAuth + MCP server + the AI add-on, then wave 1 blocks, then embeds (mcp.md §7) | 2C, 5, MCP A | 0019 | KV and Workers usage, inside the $5 plan at first |
| **8** | Deferred: username monetization, on the rails from phase 3 | 7 + legal check | later | — |
| **Mascot M0–M6** | AI assistant on public pages (mascot plan §12). **Not started**, and nothing begins before MCP C. | 6, MCP C | 0020+ | Durable Objects, R2, Workers AI; creators pay their own LLM |
| **MCP E** | Pro tier: sandboxed widgets on a separate user-content domain | MCP D | — | second domain (~$11/yr) |

**Why this order:**
- **Our own database first (2A before 2B).** Staging needs a Neon branch and the CI migration runner to exist. Because nothing is copied from Netlify (D17), 2A is set-up work only: no export, no maintenance window.
- **Images on R2 before launch (2B).** Moving bytes later would mean copying every image while the site runs. Doing it before the first real upload means production never has bytes in Postgres.
- **Staging needs no domain.** 2B runs on `*.workers.dev`. The domain purchase can wait until the week of 2C, which keeps costs at $0 until then.
- **The domain move *is* the Cloudflare cutover.** `identicuz.com` is new, so production starts on Cloudflare directly. Nothing is ever served from identicuz.com on Netlify, and there's no DNS switch-over risk.
- **Domain before usernames.** `/h/<code>` QR codes are printed "for life", so the first wave must carry the final domain (usernames.md decision 1).
- **Usernames and deletion before billing.** Billing needs:
  - the live view, to take lapsed pages offline
  - the erase job, to remove long-lapsed accounts
  - `requireActiveSession`
  - the admin audit log, for comp and suspend
- **Billing ships switched off.** That lets you test real checkout on your own comp accounts in production before anyone is charged.
- **Phase 1 can start today.** Phases 3–4 can be built on a branch before the domain exists, but not released until phase 2 is live.
- **AI comes after the paid launch.** MCP B needs billing (it's a paid add-on) and the Cloudflare Worker (its OAuth library is Workers-only). MCP A is the exception: it has no dependencies and can be slotted in whenever there's time.

---

## 7. Phase details

### Phase 0: you

- **Trademark search** (D1): CIPO, USPTO and EUIPO for "identicuz", "identicus" and "identikuz", classes 9 and 42. A self-search is free; a lawyer's clearance search costs extra.
- **Register the domain** on **Cloudflare Registrar** (at-cost pricing, no markup on renewal) for as many years as you can afford, with auto-renew. Wait until 2C is close; staging doesn't need it.
  - `identicuz.com` was unregistered on 31 Oct 2026. `identicus.com` is already taken.
  - Also register `identikuz.com` when money allows; it redirects to the apex.
- **Lock it down:**
  - registrar lock, DNSSEC
  - hardware key or authenticator app on the Cloudflare account
  - CAA records limited to the certificate authorities Cloudflare uses
- **If the domain lapses,** every printed code and the login page can be taken over.
- **Social handles:** check @identicuz on Instagram, TikTok and X.
- **Accounts** (all have free tiers; infrastructure §11 phase 0 has the full list):
  - Cloudflare (stay on Workers Free until 2C), Neon (Free plan), Sentry, an uptime monitor
  - Stripe in test mode, with the business name and statement descriptor `IDENTICUZ`
  - Resend
  - a short legal and accounting check: terms, auto-renewal rules in Ontario, the US and the EU, and Stripe Tax registration

### Phase 1: hardening now (no domain needed)

1. **Indexing:**
   - `src/routes/c/$id.tsx` gets `robots: noindex, nofollow`. Contact cards are currently indexable.
   - `src/routes/library.tsx` gets `noindex`.
2. **Recovery key at sign-up.**
   - `createAccount` issues the passcode **and** the recovery key in one `withTransaction`, using the existing `issueRecoveryKey`.
   - The forced-save screen in `page-status.tsx` shows both, with copy, download and print, and one "I saved them" checkbox.
   - They are **separate** downloads, and the copy says "Keep them in different places". A file holding both is lost or stolen together.
3. **Lock-screen polish** (payments.md section 9):
   - After an unlock, store `{ username, expiresAt }` in localStorage, inside try/catch.
   - The unlock form says "Welcome back, @name", with a "Not you?" link.
   - When the stored session has expired: "Your 7-day session ended."
4. **Brand module.** Add `src/lib/brand.ts` and route every user-visible "Imprint" through it. No visible change yet.
5. **IP hashing.**
   - `clientKey` in `src/lib/rate-limit.ts` returns a keyed hash of the IP, using the pepper with its own label (`"imprint-ip"`). No new secret is needed.
   - Old raw-IP rows expire within two days; migration 0014 also deletes them.
   - The random 2% cleanups stay until the phase 4 job replaces them.
6. ~~Count real accounts.~~ Not needed: everything on Netlify is test data (D17).

**Verify:**
- typecheck, test, lint
- a new account shows both secrets, and the recovery key works
- `/c/<id>` has `noindex`
- rate-limit keys contain no IP

### Phases 2A and 2B: our own Neon, then Cloudflare staging

These follow `plans/infrastructure.md` §11, phases 2 and 3. From this file:
- Staging has its **own** secrets, never the ones production will use (infrastructure §2.1).
- Build the host split (step 2 below) during 2B, so staging proves it in single-host mode and, once the domain exists, with two test hostnames.
- **Images on R2 (D18):** migration 0013, the `IMAGES` bucket binding, and an image-store module with an R2 backend and a Postgres backend (Postgres only for the Node unit tests). `/i/<id>` reads from R2 through the Cache API. Saving writes to R2 before the database commit. A cleanup job removes orphaned objects. Details in infrastructure §4.12.

### Phase 2C: the domain move (= infrastructure phase 4, the production cutover)

1. **Cloudflare:**
   - Buy `identicuz.com` (phase 0). Attach `identicuz.com` and `studio.identicuz.com` to the production Worker as custom domains. `www.identicuz.com` 301s to the apex through a redirect rule.
   - Go through infrastructure §11 phase 4's go/no-go checklist.
   - **Generate fresh production secrets** (pepper, session secret, email key) with `wrangler secret put`, and store them in your password manager with a second offline copy. From this moment ground rule 3 applies: they never change.
   - After the production smoke tests pass, delete the Netlify site and its database (D17).
2. **Host split** (section 5): `src/lib/hosts.ts`, the middleware, the index route branching on host, and `IMPRINT_STUDIO_URL`.
3. **Email on:**
   - Verify the domain in Resend: SPF, DKIM, and DMARC at `p=none`, raised to `quarantine` after two clean weeks.
   - Set `IMPRINT_MAIL_FROM="identicuz <security@identicuz.com>"`, plus `RESEND_API_KEY` and `IMPRINT_EMAIL_KEY`.
   - `mailMode()` then turns the email features on by itself.
4. **Rebrand:** change `BRAND_NAME`. The link-preview user agent in `link-preview.server.ts` moves to the new domain. Nothing in ground rule 2 changes.
5. **HSTS:** keep `max-age=31536000; includeSubDomains`. Submit to the preload list only after a month of stable HTTPS on every subdomain. Preloading is very hard to undo.
6. ~~Password-manager transition.~~ Not needed: there are no real users to move (D17).
7. **SEO basics:**
   - apex `robots.txt`, which points to the sitemap and applies D12
   - the studio host sends `noindex` (section 5)
   - Search Console (a domain property, verified by DNS)
   - Bing Webmaster Tools, which feeds ChatGPT search
   - `Organization` and `WebSite` structured data on the landing page

**Verify:**
- a studio path on the apex (and a public path on `studio.`) 301s to the right host
- images upload to R2, show in the studio and on public pages, and QR export with a logo works, on `studio.`
- email confirm and recovery links open on `studio.`
- the cookie is only set on `studio.`
- PR previews and `*.workers.dev` staging still work in single-host mode
- infrastructure.md's phase 4 verification list

### Phase 3: usernames, Home pages, permanent codes, takedown, admin foundation (migration 0014)

This is usernames.md phase 1 with the fixes below. Read that plan's section 8 for the column-level detail; only the differences and additions are spelled out here.

**Migration 0014, `libraries` additions:**
- `erase_after timestamptz`
- `suspended_at timestamptz`
- `suspended_reason text`
- `last_active_at timestamptz not null default now()`
- `home_creation_id text`
- `home_indexable boolean not null default true` (D11)

**Migration 0014, `creations`:**
- `unique (id, library_id)`, plus the composite foreign key from `home_creation_id`, as usernames.md has it

**`usernames` table (the registry):**
- Columns:
  - `username` (primary key, with the shape check)
  - `library_id` (unique, references libraries, `on delete set null`)
  - `status in ('owned','held','reserved','available')`
  - `owner_since`, `had_previous_owner`, `available_at`, `reason`, `updated_at`
- **Backfill:** one `owned` row per existing username.
- **Brand and look-alike rows,** reserved: `identicuz`, `identicus`, `identikuz`, `identicuzz`, `identicuzofficial`, plus the former names `imprint`, `lyynki`, `gnarkly`.
- **Claim rule, written as a whitelist:**
  - A name can be taken only when it's `available`, or `held` with a past `available_at` **and** D5 allows it (it doesn't, for now).
  - Any status added later is unclaimable by default. That's what makes phase 8 safe to add.

**`username_events` table:**
- Kinds: `assigned`, `claimed`, `released`, `transferred`, `reclaimed`.
- `ref` holds a payment id later.
- Library ids are `on delete set null`.
- Backfill one `assigned` event per existing name.

**`codes` table:**
- 8 characters from `abcdefghjkmnpqrstvwxyz23456789`
- `target in ('home','page')`
- rows are never deleted
- a partial unique index allows one Home code per account

**`reports` table:**
- Columns:
  - `creation_id` and `library_id`, both `on delete set null`
  - `reason in ('phishing','scam','impersonation','hate','sexual','illegal','other')`
  - `details` (at most 1000 characters)
  - `created_at`, `resolved_at`, `resolution`
- No reporter identity is stored. Reports are rate-limited by hashed IP.

**`admin_actions` table:**
- Columns: `admin_id`, `library_id` (`on delete set null`), `action`, `reason`, `created_at`.
- A trigger refuses every UPDATE and DELETE **except** the foreign key setting `library_id` to null. Without that exception, erasing an account would fail.

**`security_events` kinds:**
- The CHECK constraint is dropped and re-added (confirm its name in the PGlite test; Postgres names it `security_events_kind_check`).
- The new list includes every kind foreseen through phase 8 **and the MCP and mascot plans**, so later phases need no constraint change:
  - `deletion_requested`, `deletion_cancelled`
  - `account_suspended`, `account_unsuspended`
  - `support_recovery_started`, `support_action`
  - `subscription_started`, `subscription_ended`
  - `username_reclaimed`
  - `username_transfer_started`, `username_transfer_cancelled`, `username_transferred`
  - `ai_connected`, `ai_disconnected`, `ai_published` (mcp.md §2)
  - `ai_key_added`, `ai_key_removed`, `assistant_enabled`, `assistant_paused` (mascot plan §11)

**Also in 0014:**
- `page_events.entry in ('page','username','code')`, nullable
- `delete from rate_limits`
- `library_access` version 1 (section 4)

**Pre-deploy checks** (read-only, in production):
- usernames that clash with the new reserved list or the look-alike skeleton check. Decide each one; owned names are kept.
- `select version()` returns Postgres 15 or later

**Username rules** (`src/lib/username.ts`):
- Add the reserved names from usernames.md section 8, plus `pricing`, `terms`, `privacy`, `refunds`, `legal`, `blog`, `faq`, `plans`, `trial`, `subscribe`, `cancel`, `invoice`, `invoices`, `portal`, `report`, `abuse`, `mcp`, `oauth`, `staging`, `assistant`, `identicuz`, `identicus`, `identikuz`, `lyynki`, `gnarkly`.
- Add `identicuz`, `identicus` and `identikuz` to the reserved prefixes.
- **The look-alike skeleton check:** `0→o`, `1→l`, `5→s`, `rn→m`, underscores removed. It compares against reserved names, prefixes and `reserved` rows.
- **D4 (changed 11 Nov 2026):** no 4-character minimum. New names stay 3–30 characters.
- Keep the shape in sync with migration 0005.

**Account functions:**
- `createAccount` and `claimUsername` claim the registry row, set `libraries.username` and write the `assigned` event, all in one transaction. The old column is still written during the rollout.
- `checkUsername` reports `held` and `reserved` names as unavailable, with the same message as "taken". It doesn't reveal the reason.

**Sessions:**
- `getSession` returns `state`.
- `requireActiveSession()` wraps:
  - `saveCreation`, `deleteCreation`
  - `setHomePage`, `claimUsername`
  - `replacePasscode`, `createRecoveryKey`
  - `addEmail`, `removeEmail`
- Unlocking and saving update `last_active_at`. Unlocking updates it at most once an hour, to save writes.

**Public reads through the view:**
- `getPublicCreation`
- `src/routes/api/vcard.$id.ts`
- `recordEvent` in `src/lib/analytics.server.ts`
- `src/routes/i/$id.ts`, which refuses only `deleting` and `suspended` (section 4)
- the new routes below

**Image caching** (usernames.md gap 5; infrastructure §4.9):
- `/i/<id>` responses are stored with the Workers Cache API (`caches.default`) and carry `Cache-Tag: lib-<id>`. A cache hit never touches Postgres.
- browsers limited to `max-age=86400`
- **Purge on deletion and suspension** through the Cloudflare purge API, with a token scoped to cache purge on this zone (`IMPRINT_CF_PURGE_TOKEN`).
  - Purge by tag (`lib-<id>`) if it reaches Cache API entries. **Check this at build time.**
  - Otherwise, purge by URL: list the account's image ids **before** deleting the rows.
  - `caches.default.delete()` alone isn't enough: it clears only the data centre the Worker runs in.

**New routes** (apex):
- **`src/routes/$username.tsx`:**
  - The format is checked before any database query.
  - `/Cozimo` and `/@cozimo` 301 to `/cozimo`. The redirect is built from the checked name and keeps only `s` and the `utm_*` parameters.
  - Response: `Cache-Control: no-store`, and `index` only when live and `home_indexable` is set.
  - A canonical link to itself, `ProfilePage` structured data, and a new-owner banner for 30 days.
- **`src/routes/h/$code.tsx`:** the same lookup by code. Its canonical points to `/username` when that page is indexable; otherwise it's `noindex`.
- **`/l/$id`:** canonical to `/username` when it's the Home page; otherwise `noindex` (D11).
- **Shared component:** move `LinksPage` and `LinkList` into `src/components/link-hub-page.tsx`.
- **Not found:** add a root not-found component and check that the server returns a real 404.

**QR codes:**
- For the Home page, the QR encodes `<apex>/h/<code>?s=q`. Other pages keep `/l/<id>?s=q`.
- `page-status.tsx` says which: "This code always opens your Home page" or "This code always opens this page".

**Report and takedown:**
- A "Report" link on every public page opens a small form. It is rate-limited, with an always-identical reply.
- Admins see a report queue (below).

**Admin foundation:**
- **Who:** a server-only `IMPRINT_ADMIN_IDS` allowlist of library ids. It is never a database column.
- **Where:** `/admin` on the studio host.
  - It answers 404 to anyone else, including signed-out visitors.
  - It is `noindex` and linked from nowhere.
- **Every write** requires step-up (`requireStepUp`, with the passcode until phase 7). It writes `admin_actions` plus the user's `security_events` (`support_action`, or a more specific kind), which sends an email when one is verified.
- **Actions in phase 3:**
  - search by username, library id or code
  - an account summary: state, pages, the last 20 security events, open reports. Never secrets.
  - suspend and unsuspend with a reason. This takes pages offline and purges images.
  - lock all devices
  - resolve a report
  - reclaim a username (trademark or impersonation):
    - the row becomes `reserved` with a reason
    - a `reclaimed` event is written
    - the owner's account stays, with no username until they choose a new one
- **No** impersonation, no passcode view, no passcode set.

**Verify:** usernames.md section 9, plus:
- every state in section 4's table, on every public reader
- a suspended owner can sign in and sees read-only
- a non-admin gets 404 on `/admin` and on every admin server function
- every admin action appears in both logs
- `admin_actions` refuses UPDATE and DELETE in SQL

### Phase 4: account deletion and the scheduled job

This is usernames.md section 2 and its phase 2, with these changes.

**`requestAccountDeletion({ passcode, confirm })`:**
- Needs step-up.
- `confirm` is the username, or `DELETE` for accounts without one.
- Refused while `value_frozen_until` is in the future.
- In one transaction it sets `erase_after = now() + 7 days`, bumps `session_version`, and logs `deletion_requested`.
- Then it purges the account's image tag.
- A suspended account may request deletion. The erase waits while `suspended_reason = 'hold'`, which admins use for evidence.

**`cancelAccountDeletion`:**
- Needs a session, from unlocking during the grace.
- Clears `erase_after` and logs `deletion_cancelled`.
- The UI then suggests replacing the passcode.

**Billing hook,** used once phase 5 exists:
- When deletion is requested, set Stripe `cancel_at_period_end = true` and record `cancel_set_by_deletion = true`.
- When deletion is cancelled, undo it, but only if this flag is set. A cancel the user chose themselves is left alone.
- If the Stripe call fails, the deletion still proceeds; the erase step retries the cancel.

**The scheduled job:**
- A **Cron Trigger on the same Worker**, hourly (`0 * * * *`). The `scheduled()` handler in `src/server.ts` (infrastructure §4.8) calls the job functions directly.
  - This replaces the earlier design: a Netlify scheduled function calling `/api/jobs/run` with `IMPRINT_JOB_SECRET`. That design existed only because Netlify's scheduled functions are built outside Vite. On Cloudflare the cron handler is part of the same Vite build, so there's no endpoint and no job secret to protect.
  - The job logic lives in `src/lib/jobs/*.ts` as functions that take `(sql, now)`, so PGlite tests can move the clock.
  - Infrastructure §4.8's daily and 15-minute crons fold into this hourly one: hourly is often enough for lapse warnings, and one schedule is simpler. Add a second cron only if a job needs one.
  - Each job pings the uptime monitor's heartbeat URL (infrastructure §8.3).

**Each run has a time budget of 20 seconds** (a cron gets 30 s of CPU on Workers Paid; Workers Free gives 10 ms, so jobs only run properly after 2C). It does these steps in order, each in small batches, and picks up where it stopped on the next run:
1. **Erase** accounts past `erase_after`, skipping those under a `hold`. Per account:
   - First, cancel the Stripe subscription immediately (from phase 5). If that fails, skip the account and retry next run.
   - Read the account's image ids (they are needed for R2 and for the purge after the rows are gone).
   - Then, in one transaction:
     - mark the `usernames` row `held`, with `available_at = now() + 90 days` and reason `deleted`
     - **or** release it straight to `available` when the account was never live (D7)
     - write the `released` event
     - delete the rate-limit rows keyed by account id or username: `step-up:`, `email-code:`, `email-verify:`, `replace-passcode:`, `recover-user:`
     - delete the `libraries` row
   - After the commit, delete the account's objects from R2 (`IMAGES.delete(keys)`, up to 1,000 keys per call), then purge the image cache. If R2 fails, the orphan sweep below catches it.
2. **Phase 6 additions:** lapse notices, and marking long-lapsed and stale unpaid accounts for deletion (section 7, phase 6).
3. **Housekeeping:**
   - `rate_limits` older than 2 days
   - `page_events` older than 13 months (D16)
   - `stripe_events` older than 30 days
   - expired `auth_challenges` and `email_recoveries`
   - **R2 orphan sweep** (daily, in batches): delete objects under `img/` older than 24 hours that have no `images` row. These come from a save that wrote to R2 and then failed, and from rows removed by `on delete cascade` (infrastructure §4.12).
   - This replaces the random cleanups in `rate-limit.ts` and `analytics.server.ts`.

**Verify:**
- the erase module, with time moved forward: everything about the account is gone, the code survives with no owner, the name is held, and a second run changes nothing
- the cron handler runs locally with `wrangler dev --test-scheduled`, and its heartbeat shows up after the first production run
- deletion is refused during a recovery freeze

### Phase 5: billing core, paywall off (migration 0015)

**Migration 0015:**
- **`subscriptions`:**
  - Columns:
    - `library_id` (primary key, references libraries, `on delete cascade`)
    - `stripe_customer_id` (unique, not null)
    - `stripe_subscription_id` (unique)
    - `status` (checked against Stripe's statuses: `incomplete`, `incomplete_expired`, `trialing`, `active`, `past_due`, `canceled`, `unpaid`, `paused`)
    - `price_id`, `trial_end`, `current_period_end`, `cancel_at_period_end`, `cancel_set_by_deletion`, `ended_at`, `synced_at`
  - One row per account. It always holds the latest subscription, so resubscribing replaces it.
- **`stripe_events`:** `id` (primary key), `type`, `received_at`
- **`billing_notices`:** `(library_id, kind, for_date)` as the primary key, so each warning is sent once
- **`card_fingerprints`:** `(fingerprint_hmac, library_id, seen_at)`, for D9 measurement only
- **`libraries` additions:**
  - `plan_override text check (plan_override in ('comp','legacy'))`
  - `trial_used_at timestamptz`
- **`app_settings(key primary key, value)`** with `('paywall','off')`
- **`library_access` version 2** (section 4)

**Stripe client:**
- The official `stripe` package, pinned to an exact version and one API version.
- It handles webhook signature checks and request idempotency keys.
- On Workers, use `Stripe.createFetchHttpClient()`, and verify webhooks with `constructEventAsync` + `Stripe.createSubtleCryptoProvider()` (infrastructure §4.11).
- Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_TRIAL_FEE`.
- Test-mode values are staging Worker secrets and live values are production Worker secrets (`wrangler secret put … [--env staging]`). They're never shared.

**`startCheckout()`** (studio):
- `requireActiveSession`, same-origin, and rate limits per account and per IP.
- Refused if the state is already `active` or `grace`.
- Checkout settings:
  - `mode: 'subscription'`
  - `client_reference_id`, `metadata.library_id` and `subscription_data.metadata.library_id` are all set to the library id
  - reuse the existing `stripe_customer_id` when there is one
  - **trial only when `trial_used_at` is null:** `trial_period_days: 7` plus the one-time $1 price as a second line item
  - otherwise only the monthly price
  - `automatic_tax`
  - `consent_collection.terms_of_service: 'required'`
  - `custom_text` near the button: "Then $5.99/mo. Cancel anytime."
  - `expires_at` one hour out
  - success and cancel URLs on `studio.`
  - an idempotency key
- **Before it is called,** the client saves the open page with the existing `saveCreation`.
- **It returns the URL,** and the client calls `location.assign(url)`. The CSP's `form-action 'self'` (`src/start.ts`) would block a form post that redirects to Stripe.
- **Test in test mode** that the $1 is charged at signup and the $5.99 on day 7.

**Webhook `src/routes/api/stripe/webhook.ts`** (studio, POST only):
- Read the raw body and verify `Stripe-Signature` (5-minute tolerance). Reject anything else with 400.
- In one `withTransaction`:
  - insert into `stripe_events` with `on conflict do nothing`. If nothing was inserted, it's a duplicate: return 200.
  - handle the event
  - commit
- Any error rolls back and returns 500, so Stripe retries. An event is never marked done without being handled.
- **One sync function**, `syncSubscription(sql, libraryId)`, used by both the webhook and the return page:
  - **fetches the subscription fresh from Stripe** rather than trusting the event body, which makes the order events arrive in irrelevant
  - upserts the row
  - sets `ended_at` the first time the status leaves `trialing`, `active` or `past_due`
  - logs `subscription_started` or `subscription_ended`
- **Events handled:**
  - `checkout.session.completed`:
    - link the customer to the library from metadata; refuse it if the customer is already linked to a different library
    - set `trial_used_at`
    - record the hashed card fingerprint
  - `customer.subscription.created`, `.updated`, `.deleted` and `invoice.paid` / `invoice.payment_failed`: sync
  - `charge.dispute.created`: email the admin address (`IMPRINT_ADMIN_ALERT_EMAIL`). Nothing is done automatically.
- An event for a library that no longer exists is logged and acknowledged.

**`/billing/return?session_id=…`** (studio):
- The server retrieves the Checkout Session from Stripe and checks that `client_reference_id` equals the signed-in library.
- It then runs `syncSubscription`. The page works even if the webhook is late.

**Billing email as the recovery email** (payments.md section 4.2, made safe):
- Only when the account has no email:
  - the return page offers "Use j•••@gmail.com for alerts and recovery?"
  - the server reads the address from the Stripe customer, never from the client
  - it goes through the existing `addEmail` (step-up, then a 6-digit code) and `verifyEmail` flow
- **Never sync later billing-email changes** made in Stripe's portal into `account_emails`. That would let anyone with portal access swap the recovery address without the passcode.

**Portal:**
- **`openBillingPortal()`** (studio): needs a session. It creates a portal session and the client calls `location.assign`.
- **Portal configuration:**
  - cancel at the end of the period
  - update the card
  - invoices
  - update address
- **`/billing` on the apex** needs no login. It links to Stripe's hosted portal login page, which uses an email one-time code. Even someone with no passcode and no recovery can stop renewing.

**Entitlements:** they become `entitlementsFor(access)`, which adds `publish`. Today's `FREE_ENTITLEMENTS` limits become the single paid plan, and unpaid accounts get the same building limits. One price; an upgrade tier comes later through a Stripe subscription update with proration.

**Admin billing tools:**
- comp and uncomp (`plan_override`)
- a link to the Stripe customer in the dashboard
- search by billing email, through Stripe's customer search, then the customer id, then the library
- **assisted recovery:**
  - it starts the existing email recovery, with its 72-hour wait, cancelled by unlocking
  - it goes to the verified account email, or, if there is none, to the Stripe billing email
  - it logs `support_recovery_started`, and the user sees it on every signed-in device
- Refunds are done in the Stripe dashboard.

**Fraud:**
- Hosted Checkout brings Radar and 3-D Secure.
- Rate limits on `startCheckout`.
- An account is needed before checkout.
- Consider blocking prepaid cards with a Radar rule.

**Verify** (Stripe test mode, `stripe listen --forward-to localhost:8080/api/stripe/webhook`, test clocks):
- $1 at signup, then $5.99 on day 7
- a replayed event changes nothing
- a forged signature gets 400
- an out-of-order `updated` before `created` ends in the right state
- the return page works with the webhook disabled
- a second checkout gets no trial
- the paywall is still off, so every account stays live

### Phase 6: paid launch (migration 0016)

**Paywall:**
- **Publish** in the studio, for `unpaid` and `lapsed` accounts, opens a sheet:
  - "Start your 7-day trial for $1"
  - right under it: "then $5.99/mo · cancel anytime"
  - "Resubscribe" when there's already a subscription history
- Pages that aren't published:
  - show "Publish to get your link and QR code"
  - hide QR download and link copy
  - stay previewable in the studio
- The page itself is what's gated (section 4), so a client-side bypass gets nothing.

**Landing page and legal:**
- `/` landing, `/pricing`, `/terms`, `/privacy`, `/refunds`
- The pricing table is rendered from the same entitlements object.
- **Terms cover:**
  - the $1 isn't refunded
  - cancelling keeps access to the end of the period
  - pages go offline after 14 days
  - erasure after 90 more days
  - deleting the account releases its username, with no refund
  - names may carry a price in future
  - trademark takeback
- **Structured data:** `SoftwareApplication` with an `Offer` on pricing, and `FAQPage` on the FAQ.

**Lapse handling,** added to the job:
- **Notices**, idempotent through `billing_notices`, sent by email if verified and always shown in the studio:
  - grace started, "offline on <date>"
  - 3 days before going offline
  - the day it goes offline
- Printed QR codes stop working when the page goes offline, so the copy says so plainly.
- **Long-lapsed accounts:** `lapsed` and offline for 90 days. Set `erase_after = now() + 7 days` and send an email. The normal erase follows.
- **Stale unpaid accounts** (D7): `unpaid` with `last_active_at` older than 30 days. Same path. The studio shows "Unpublished accounts are removed after 30 days without use."

**Migration 0016** (the launch, data only):
- `update libraries set plan_override = 'legacy' where plan_override is null and id not in (select library_id from subscriptions)`
- then `update app_settings set value = 'on' where key = 'paywall'`

**Dispute prevention:**
- Stripe's trial-ending reminder on
- receipts that include the portal link
- one-click cancel in the studio and at `/billing`
- refund when in doubt
- the descriptor `IDENTICUZ`

**Verify:**
- with test clocks, walk an account through unpaid, trialing, active, past_due, canceled, grace, lapsed (offline) and the deletion mark, checking pages, the studio and emails at each step
- resubscribing during `lapsed` brings everything back at once
- existing accounts stay live after 0016

### Phase 7: passkeys (migration 0017)

This is account-security.md phase B, with:
- **`rpID`** = the apex (`identicuz.com`), so passkeys work on `studio.` and on any future subdomain.
- **Expected origin:** `IMPRINT_STUDIO_URL`. Use `localhost` in dev. Never a `*.workers.dev` or `netlify.app` origin in production.
- **Never change the RP ID.** This is the main reason the domain is permanent.
- Pin exact versions of `@simplewebauthn/server` and `@simplewebauthn/browser`.
- Once an account has a passkey, removing a passkey or changing the email accepts only a passkey.
- Admins (`IMPRINT_ADMIN_IDS`) must have a passkey; `/admin` actions then require a passkey step-up.

### Phase 8: username monetization (deferred; section 11)

---

## 8. Ways back in, from strongest to weakest

| Layer | Exists from | Works without the passcode? |
|---|---|---|
| A passkey | phase 7 | yes |
| The recovery key, with the username | already built; required at sign-up from phase 1 | yes |
| Email recovery, with a 72-hour wait that unlocking cancels | built; on from phase 2 | yes |
| Admin-assisted recovery: the same email flow and wait, plus an alert | phase 5 | yes |
| `/billing` through Stripe's portal: stop paying even with every other layer gone | phase 5 | for billing only |

After any recovery:
- `session_version` is bumped
- the key used is burned
- `value_frozen_until` is set 72 hours out
- deletion, email changes, passkey removal and (later) transfers wait until it passes
- every AI connection (MCP grant) is revoked, and any page assistant is paused until the owner confirms it (mcp.md §2, mascot plan §3)

---

## 9. Threats and what stops them

| Threat | Mitigation | Phase |
|---|---|---|
| Stolen passcode | Step-up for every factor change; alerts; passkey-only changes once a passkey exists | built / 7 |
| A browser left unlocked | Rotation, deletion and factor changes all need the passcode | built / 4 |
| Taken-over inbox | 72-hour cancellable wait, alerts on every device, freeze afterwards | built |
| Someone with Stripe portal access | Can only cancel or change the card. A billing email change never reaches recovery. Pages survive 14 days. | 5 |
| Forged or replayed webhook | Signature check, `stripe_events` idempotency inside the transaction, fresh fetch from Stripe | 5 |
| Card testing with $1 checkouts | Account needed first, rate limits, Radar, 3-D Secure | 5 |
| Admin account compromised | Allowlist kept out of the database, step-up (then passkey) on every action, dual logs, user alerts, no impersonation | 3 / 7 |
| Leaked database | Peppered hashes, encrypted emails, hashed IPs, no admin flag in the database | built / 1 |
| Domain lapse or hijack | Long registration, auto-renew, registrar lock, hardware-key 2FA, CAA | 0 |
| Phishing pages on our domain (Safe Browsing flags the whole domain) | Pay to publish, Report link, suspend with image purge, Search Console security alerts | 3 / 6 |
| Look-alike or impersonating names | ASCII only, skeleton check, reserved rows, new-owner banner, reclaim | 3 |
| Username squatting | `createAccount` limits, reserved and protected names, unpaid-account expiry | 3 / 6 |
| Old owner's audience hijacked after a name changes hands | QR codes encode `/h/<code>`, never the name; 90-day holds; new-owner banner | 3 |
| Old owner's page cached after deletion | `no-store` on username and code pages; image cache tags purged | 3–4 |

---

## 10. SEO and AEO spec

Ranking for category searches comes from content and mentions, not from the domain name. The work:

**Already an advantage:** server rendering. Crawlers and AI bots that don't run JavaScript still see the content.

**Indexing:**

| Path | Indexing |
|---|---|
| Marketing pages | indexed |
| `/username` | indexed when live and `home_indexable` is on |
| `/l/` and `/h/` | canonical to `/username`, or `noindex` |
| `/c/` | always `noindex` |
| studio host | `X-Robots-Tag: noindex` |
| Anything not live | 404 + `noindex` + `no-store` |

**Sitemap:** the marketing pages plus indexable Home pages. It's generated per request and cached briefly.

**Structured data:**
- `Organization` (with `sameAs` your social accounts) and `WebSite` on the landing page
- `SoftwareApplication` + `Offer` on pricing
- `FAQPage` on the FAQ
- `ProfilePage` on user Home pages

**Content for AI answers:**
- "how to" pages (a QR code for a menu, a digital business card)
- an honest comparison page ("identicuz vs Linktree")
- an FAQ

**Off-site:**
- Search Console and Bing Webmaster Tools
- Product Hunt, Reddit and review sites, to get your first mentions

**Growth loop:** "Powered by identicuz" stays on pages unless the plan hides it. It's the main word-of-mouth channel once pay-to-publish removes free pages.

---

## 11. Username monetization rails (built now, used later)

**What phases 3–4 build, so that phase 8 only adds:**
- **One registry row per name,** with row locking on claim. A future "pending purchase" status is a new value and a migration that changes the constraint. Because the claim rule is a whitelist, new statuses are safe by default.
- **`reserved` rows with a reason** (`premium`, `trademark`). Reserved words can be held back for sale.
- **D5:** released names stay held, which keeps them available to sell.
- **`username_events`** is append-only history, with `ref` for payment ids. It's needed for disputes and chargebacks.
- **`codes`:** printed QR codes never depend on the username, so a sale can never redirect anyone's printed codes.
- **New-owner banner** fields: `had_previous_owner`, `owner_since`.
- **Freeze, step-up and passkeys** protect the seller. The transfer event kinds already exist in `security_events`.
- **Stripe customers per account** let a one-time name purchase (`mode: 'payment'`) reuse the same customer.
- **Terms** already say names may carry a price, deletion releases them, and trademark names can be taken back.

**What phase 8 adds later** (from usernames.md section 3, in this order):
1. **We sell released or premium names at a fixed price.**
   - A `pending` status with an expiry, held a little longer than the Checkout session's `expires_at`.
   - The name moves only after `checkout.session.completed`, in one transaction with its event.
   - A chargeback returns the name.
2. **Transfers between users.**
   - A 72-hour wait with cancel, step-up and a passkey for both sides.
   - Before that: a legal check (marketplace rules, EU DAC7), and Stripe Connect with payouts held 14+ days.
3. **Auctions:** only for names we sell, never between users.

**Not in scope:** users renaming their own username. Names still never change once set, except by admin reclaim.

---

## 12. Verification checklist (every phase)

**Checks:**
- `npm run typecheck`
- `npm test`, with the new test files added to the list in `package.json`
- `npm run lint`
- `npm run check:auth`

**PGlite tests:**
- each migration applied on top of all the earlier ones
- the `library_access` state matrix
- the claim rule
- the erase module with time moved forward
- webhook idempotency
- `routeHost`

**Browser:**
- before/after screenshots of the studio and My creations on mobile and desktop (Edge through Playwright)

**After each deploy** (production smoke checks):
- a smoke-account image loads from `/i/<id>` (served from R2)
- unlock works
- saving works
- images load in the studio
- `/username` resolves (from phase 3)
- `curl -I` shows the right caching and robots headers

---

## 13. What changed from the earlier plans

| Earlier plan said | Now | Why |
|---|---|---|
| payments.md: pay first, then the account is created at `/welcome`; `pending_signups`; drafts in localStorage and IndexedDB | Account first, then pay to publish (D2). No `/welcome`, no `pending_signups`. | Removes the "paid but no account" state and the reservation race |
| payments.md 0010/0011, usernames.md 0010/0011, account-security 0010_passkeys | One ledger (section 3) | The numbers collided |
| payments.md roadmap: usernames at step 7 | Usernames and deletion before billing | Billing needs the live view, the erase job and `requireActiveSession` |
| `suspended_at` defined twice; payments.md blocked login | Defined once; login allowed, read-only (D10) | One meaning; owners keep access to their data |
| Live view = not deleting and not suspended | Also covers billing states and the paywall switch (section 4) | One live check |
| `/i/` offline for every non-live account | Only `deleting` and `suspended` | Lapsed and unpaid owners' studios would break |
| `/i/` only on the apex | Served on both hosts, never redirected | `Cross-Origin-Resource-Policy` and the canvas would break the studio |
| Deletion cancels billing immediately | `cancel_at_period_end` when requested, undone on cancel, cancelled for good at erase | Deletion has a 7-day grace that can be cancelled |
| Billing email becomes the recovery email automatically | Offered once, confirmed by code with step-up; never synced afterwards | Portal access must not change recovery |
| Erase job inside the scheduled function | The scheduled function calls `/api/jobs/run`, protected by a secret | `db.ts`, mail and Stripe are Vite modules |
| One trial per card, enforced | Measured only (D9) | Enforcing after checkout causes surprise charges |
| Names free after a 90-day hold (open question) | Held until monetization is decided (D5) | Keeps the option open; the reverse is impossible |
| Recovery key optional | Required at sign-up, saved separately from the passcode | Account loss with money involved |
| Username monetization phases 4–5 | Deferred; rails in section 11 | Your decision |
| *Revision of 31 Oct 2026:* | | |
| Working name Lyynki (or Gnarkly) | **identicuz**, lowercase | Your decision |
| One Netlify site forever; domain added to it | Cloudflare Worker for production; fresh Neon database and fresh secrets; Netlify deleted after 2C (ground rule 4, D13, D17) | `plans/infrastructure.md` |
| Ledger 0010–0013 | 0013–0019+ (0013 is image storage); 0010 and 0011 retired | `0012_creation_revision` shipped and collided with the old ledger |
| Phase 2 = add domains on Netlify | 2A Neon → 2B Cloudflare staging (no domain) → 2C cutover on the new domain | Lets everything up to 2C run for $0 |
| `VITE_PUBLIC_SITE_URL`, `VITE_STUDIO_URL` | `IMPRINT_PUBLIC_SITE_URL`, `IMPRINT_STUDIO_URL`, read at runtime | Staging and production are built from one commit |
| Netlify scheduled function → `/api/jobs/run` + `IMPRINT_JOB_SECRET` | Hourly Cron Trigger inside the Worker | No separate build, so no endpoint or secret |
| `Netlify-Cache-Tag` + `purgeCache` | Cache API + `Cache-Tag` + Cloudflare purge API | New host |
| CAA: Let's Encrypt only | CAA: the certificate authorities Cloudflare uses | New host |
| Account state `draft` | `unpaid` (D14) | "Draft" already means unsaved page edits |
| infrastructure.md: `page_events` raw 90 days + rollups | Raw 13 months, no rollups yet (D16) | One rule; the studio only shows 90 days today |
| infrastructure.md §4.8: `pending_signups` cleanup | Dropped | `pending_signups` doesn't exist (D2) |
| security_events kinds for AI added by each AI plan | All added in 0014 | One constraint change, not three |
| infrastructure.md: export the Netlify database to Neon, keep a Netlify redirector forever | Nothing copied; no redirector (D17) | Everything on Netlify is test data (your decision) |
| Images as `bytea` in Postgres; R2 "later, at ~1 GB" | R2 from 2B, before the first real upload (D18, migration 0013) | Smaller database and backups, cheaper storage, no copy job later |

---

## 14. How the companion plans fit

**`plans/infrastructure.md`** (hosting, CI/CD, backups, costs)
- Its phases map to this file: infra 0 → phase 0, infra 1 → phase 1, infra 2 → 2A, infra 3 → 2B, infra 4 → 2C, infra 5 → runs alongside phase 3.
- Where it cites `payments.md` or `usernames.md` phases, read the matching phase here (its §9 and "Order against the other plans" table were updated to say so).
- **Cloudflare Access on `/admin*` is only an outer layer.** Admin server functions are called through `/_serverFn/…`, not under `/admin`, so Access doesn't cover them. The `IMPRINT_ADMIN_IDS` check in every admin function stays the real gate. Access also shows its own login page instead of the 404 section 7 asks for. That's acceptable, because the 404 only hides that the page exists.
- **No Netlify redirector** (D17). Its §10 now only says to delete the Netlify site after 2C. Its old "export the Netlify database" step in phase 2 is gone too.

**`plans/mcp.md`** (people's own AI builds their pages)
- MCP A can be built any time after phase 1. MCP B–D come after phases 2C and 5. Migrations are 0018 and 0019 in section 3.
- **Two meanings of "publish", kept apart:**
  - *Account level:* the paywall. `library_access.live` and `entitlements.publish`; phase 6's "Publish" sheet opens checkout for `unpaid` and `lapsed` accounts.
  - *Page level:* `creations.published` and `creation_drafts` (MCP §5).
  - A page is public only when **both** are true (ground rule 5). The studio's Save keeps meaning "save and publish this page"; for an account that isn't live it saves, and the page stays offline behind the paywall.
- Revoking every AI grant joins the list in section 8: recovery, `lockAllDevices`, suspension and deletion each revoke them.
- `OAUTH_KV` is a new Cloudflare binding per environment (infrastructure §4.2).

**`plans/ai_mascot(not_started).md`** (AI assistant on public pages)
- **Not started**, and stays that way until MCP C. Its migrations take the next free numbers after 0019.
- It needs one more domain for user-uploaded files (`identicuzusercontent.com`, shared with MCP E). Buy it when MCP E or mascot M0 starts.
- Its report button feeds phase 3's report queue. Its pause-after-recovery rule uses section 8's 72-hour freeze.
- Its "identicuz Pro" plan ($14.99–19.99) is the "upgrade tier" phase 5 leaves room for. It's a second Stripe price, upgraded with proration.
