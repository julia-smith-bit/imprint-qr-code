# Tasks: usernames and user accounts

The working list for finishing usernames and accounts. `plans/master-plan.md` decides the order; the companion plans hold the detail. Each session below says what it covers. When a session ends, its log says what was built.

**How a task moves:**
- `[ ]` not started
- `[~]` built and tested by Claude, **waiting for you to check it**
- `[x]` **you** saw it working as planned, with the date you said so

A task is never marked `[x]` without your word. If you find a problem, it goes back to `[ ]` with a note.

**Whenever anything changes** (a build, a fix, a deploy, a decision), this file is checked and every affected status is updated in the same piece of work.

---

## IMPORTANT: come back to these

- [ ] **Session 2 (email and admin in production) was skipped for now, on 11 Nov 2026 (your decision). We must come back to it.** Until then, production has no email recovery, no security alerts, no company-name claims and no usable `/admin`. When we do it: **set it up and test it on staging first, then production.**

---

## Baseline: built before this file existed (audited 11 Nov 2026)

These are in the code and covered by unit tests: typecheck clean, 430/430 tests pass on `cloudflare-port` at `4bd932b`. Most have **not** been tried on production yet.

- **Sign-in:** 16-character passcode, peppered HMAC, 7-day `__Host-` session cookie, "Lock on all devices"
- **Step-up:** replacing the passcode needs the current one; old passcode and other devices die at once
- **Recovery key:** create or replace in My creations; "Lost your passcode?" with username + key; 72-hour freeze after recovery
- **Optional email:** encrypted, with a 6-digit code, alerts and a 72-hour recovery that unlocking cancels. **Off in production** (no Resend key yet).
- **Security events:** Recent activity in My creations
- **Username format:** `a-z 0-9 - _`, 3–30 characters; `john-doe`, `john_doe` and `johndoe` count as one name (migration 0015)
- **Protected company names:** 655 companies, 1,188 handles; claim flow with work email, DNS TXT and admin review on `/admin` (migration 0016). **Hidden in production** until email is on.
- **Hosting:** Cloudflare Workers on identicuz.com + studio.identicuz.com and staging; host routing in `src/server.ts` + `src/lib/hosts.ts`; images on R2 (migration 0018); production secrets set (pepper, session secret, email key)

---

## Decisions needed from you (before the session that uses them)

- [x] **Shortest username: 3 characters** (decided by you, 11 Nov 2026). Keeps today's 3–30 rule; master plan D4's 4-character minimum is dropped.
- [ ] **Review the reserved common words and surnames** (`tyler`, `williams`, `cooper`, `delta`, `target`, …) in `data/protected-names/review.md`. Any that shouldn't be reserved go in `drop` in `brands.json`. *Any time.*
- [x] **No brand module** (decided by you, 11 Nov 2026). The rebrand was done in place on 3 Nov; `src/lib/brand.ts` is not built.

---

## Session 0 — 11 Nov 2026: audit and this file

- [~] **Confirm the local copy is the latest:** `cloudflare-port` matches GitHub and contains everything on `main` plus the 3 Cloudflare commits. Only `website-demo-plans` isn't local, and it holds 3 plan files (demos, playable ads), no code.
- [~] **Report what's built and what's missing** for usernames and accounts (in the chat on 11 Nov 2026).
- [~] **Create `plans/TASKS.md`** (this file).

---

## Session 1 — 11 Nov 2026: fix what's live now (security hardening, no migration)

Master plan phase 1 leftovers. Built on `cloudflare-port`, **committed as `0ca91c5` and pushed to GitHub** (11 Nov 2026), and **deployed to staging** (version `696fe168`, 11 Nov 2026; same code as the commit). **Not on production yet:** identicuz.com still has the old behaviour.

Each item says where Claude checked it: **local** (dev server + Docker database) and/or **staging** (studio.staging.identicuz.com, rechecked 11 Nov 2026).

- [~] **Contact pages are never indexed.** `/c/<id>` carries `<meta name="robots" content="noindex, nofollow">`, and the Worker adds `X-Robots-Tag: noindex` to `/c/` and `/api/vcard/` on every host (`src/routes/c/$id.tsx`, `neverIndexed` in `src/lib/hosts.ts`, `src/server.ts`). *Checked: local, staging (page and vCard).*
- [~] **Missing pages return a real 404.** Missing `/l/` and `/c/` pages throw `notFound()`, and any unknown address in the app gets a friendly "This page is not here" page (`src/components/not-found-page.tsx`). Every 404 also carries `noindex` and `Cache-Control: no-store`. *Checked: local, staging.*
- [~] **IPs are hashed in stored rate-limit keys.** A keyed hash with label `imprint-ip` under the pepper (`src/lib/ip-hash.ts`, `src/lib/client-key.server.ts`), used by every limit stored in `rate_limits` (sign-up, unlock, recovery, username checks, analytics…). Two limits are kept only in memory and never stored, so they still use the IP: QR downloads and the studio's save burst limit. *Checked: local, and staging on 11 Nov 2026 once Claude had the staging database address (the `rate_limits` keys hold hashes, no IPs).*
- [~] **Recovery key at sign-up.** `createAccount` makes the account, passcode and recovery key in one transaction (`insertAccount` in `src/lib/account-security.ts`). The studio shows the passcode, then the recovery key, each with its own copy, download and "I saved it" box. Recent activity shows "New recovery key made". Tour copy updated to match. *Checked: local, staging (`@smoke-nov11`).*
  - *Different from the plan:* two screens, one after the other, instead of one screen with one checkbox. It reuses the recovery flow's screens, and keeps the two secrets apart.
- [~] **Lock-screen polish.** The device remembers the username and session end (`identicuz-last-account`, never the passcode). The unlock form then says "Welcome back, @name", fills in the username, adds "Your 7-day session ended." when it ran out, and offers "Not you?". Lock on this device forgets it (`src/lib/last-account.ts`, `src/routes/library.tsx`). *Checked: local, staging (Lock forgets, unlock remembers, expired greeting, "Not you?" clears).*
- [~] **More reserved usernames:** website pages (`link-in-bio`, `pricing`, `terms`, …), billing words, studio words, and `identicus`, `identikuz`, `gnarkly` (also as prefixes). *Checked: unit tests, staging (`pricing`, `link-in-bio`, `identicus` refused).*
- [~] **Look-alike check for reserved names:** `0`→o, `5`→s, `rn`→m, `1`→l or i. `adm1n`, `supp0rt`, `rnoderator`, `r00t` are refused; `turnover`, `r00tbeer`, `pr1ya` are fine. *Checked: unit tests, staging (`adm1n`, `supp0rt`, `rnoderator` refused; `turnover-check`, `r00tbeer-fan` available).*
- [~] **3-character decision recorded** in the master plan (D4, phase 3, threats table, section 11). *Checked: in the file.*
- [~] **Deploy session 1 to staging:** version `696fe168`, 11 Nov 2026, live at 100%. Nothing in the code changed after it was built. *Checked: `wrangler deployments list`.*
- [~] **Commit session 1:** `0ca91c5` on `cloudflare-port`, pushed to GitHub, 11 Nov 2026.
- [ ] **Deploy session 1 to production,** once you've checked staging.
- [ ] **Remove the staging test account `@smoke-nov11`** and its test contact page, if you want (left there for now).

**How to check it yourself** on https://studio.staging.identicuz.com (or locally: `npm run dev -- --port 8090`, with the `identicuz-pg` Docker database):
1. Build a contact page, press Save, pick a username. You should get the passcode screen, then the recovery key screen.
2. In My creations → Security, the recovery key shows as made, and Recent activity lists "New recovery key made".
3. Press Lock, then reopen My creations: "Enter your passcode", no name (Lock forgets). Unlock, and from then on, when the session has ended, the form says "Welcome back, @name".
4. Open your contact page at `staging.identicuz.com/c/<id>`: the page source has `noindex, nofollow`. Open `staging.identicuz.com/c/aaaaaaaaaaaaaaaa`: "This page is not here", and the browser's Network tab shows 404.
5. Try usernames `pricing`, `adm1n`, `link-in-bio`: "That username is reserved. Try another."

**Session log:**
- *Build:* typecheck clean; 444 tests pass (14 new: account creation on PGlite, IP hash, remembered account, host rules, reserved and look-alike names); lint has no new warnings; production build and public-bundle check pass.
- *Local (Edge via Playwright):* sign-up shows both secrets and stores the recovery key; `rate_limits` keys hold hashes, no IPs; saved `/c/` page and its vCard carry `noindex`; missing pages 404 with `noindex` and `no-store`; Lock forgets the name, unlock remembers it, an expired session shows the greeting and "Not you?" clears it.
- *Staging (Edge via Playwright and curl):* everything above except the `rate_limits` table, plus the username picker's reserved and look-alike answers.
- *Not checked anywhere:* the tour's new wording (the tour was skipped in the browser runs), and a phone-sized screen.

## Session 2: switch on email and admin (skipped for now, see IMPORTANT)

**Order when we come back:** staging first (Resend on the staging sender, secrets with `--env staging`, test everything below on staging), then production.

Nothing here is code. Without it, email recovery, alerts, the company-name claim and `/admin` don't work in production.

- [ ] **Verify identicuz.com in Resend:** SPF, DKIM, DMARC at `p=none` (raise to `quarantine` after two clean weeks).
- [ ] **Set staging, then production secrets:** `RESEND_API_KEY`, `IMPRINT_MAIL_FROM="identicuz <security@identicuz.com>"`. The email key is already set.
- [ ] **Set `IMPRINT_ADMIN_IDS`** to your own account's library id, on staging, then production.
- [ ] **Keep copies of the production pepper, session secret and email key** in your password manager plus an offline copy. They can never change now (ground rule 3).
- [ ] **Try on staging, then on production:** add an email, get the code, get an alert after replacing the passcode, run an email recovery and cancel it by unlocking, open `/admin`.

## Session 3 — 11 Nov 2026: username registry and account states (migration 0019)

Master plan phase 3, database half. **Committed as `dfb8a33`, merged into `main` (PR #12), migration 0019 applied to the staging database, and deployed to staging as `f704c015`** (11 Nov 2026). **Not on production yet.** Checked locally and on staging.

- [~] **Migration `db/migrations/0019_usernames_and_states.sql`** (additive only):
  - `libraries`: `erase_after`, `suspended_at`, `suspended_reason`, `last_active_at`, `home_creation_id`, `home_indexable`
  - `usernames` registry keyed by `username_key` (`owned`, `held`, `reserved`, `available`), backfilled from `libraries`, plus reserved rows for `identicuz`, `identicus`, `identikuz`, `identicuzz`, `identicuzofficial`, `imprint`, `lyynki`, `gnarkly`. **Replaces usernames.md's `username_holds` table.**
  - `username_events` (from 0015) gains `reclaimed`, and one `assigned` row per name in use
  - `codes` (8 characters without look-alikes, never deleted, one Home code per account)
  - `reports`; `admin_actions` (append-only by trigger)
  - every later `security_events` kind in one constraint change
  - `page_events.entry`; `rate_limits` cleared
  - `library_access` view, version 1 (`active`, `suspended`, `deleting`)
  - *Checked: PGlite (fresh database and on top of existing names), local Docker Postgres 16 with existing accounts.*
  - *Different from the plan:*
    - **The Home page link is a plain foreign key plus a trigger** (must be one of the account's own Link Hubs), not the composite key `unique (id, library_id)`. The composite key's `on delete set null (column)` needs Postgres 15+, and I couldn't confirm Neon's version from here.
    - **A database trigger keeps the registry in step with `libraries.username`.** It covers every path that writes a name, company-name grants and withdrawals included, and refuses a held or reserved name even if the app forgot to check. So `libraries.username` stays, and the planned later "drop `libraries.username`" migration may never be needed.
    - **New column `usernames.previous_library_id`:** a name let go by a rename (a company grant) is held for that account only, so a withdrawal can give it back. After an erase it's empty, so nobody can take the name (D5).
    - **An account can't be deleted while it still owns a name** (database check). Session 6's erase step must release the name first.
- [~] **Claim rule as a whitelist** (`username_claimable` in SQL, `usernameClaimable` / `claimFirstUsername` in `src/lib/account-security.ts`): a name is free only with no row, `available`, already yours, or let go by you in a rename. Sign-up and claiming a name write the name, its registry row and an `assigned` event in one transaction. Held and reserved names say "That username is taken." without the reason. *Checked: PGlite; local picker (`held-name` → taken; `brand-new-name` → available).*
- [~] **`getSession` returns `state`; `requireActiveSession()`** (`src/lib/session.server.ts`, `src/lib/account-access.ts`). Writes refused for suspended, deleting (and later lapsed) accounts: save, delete page, claim a name, new passcode, new recovery key, add/confirm/remove email, every company-name request step. Signing in, Lock, recovery still work. *Checked: local, suspended account signs in, save refused with "Your account is suspended…", nothing saved.*
- [~] **`last_active_at`** updated on every save, and on unlock at most once an hour.
- [~] **Every public read goes through `library_access`** (`src/lib/public-creation.ts`): Link Hub and contact pages, vCard, analytics events, `/i/<id>` (refuses only deleting and suspended). *Checked: PGlite for each reader; local, a suspended or deleting account's page and vCard answer 404, and come back when cleared.*
  - *Known gap until session 5:* an image already in Cloudflare's edge cache keeps being served for up to a day after a suspension, because a cache hit never reaches the database. Session 5's cache purge closes it.
- [~] **State tests:** every combination of `erase_after` and `suspended_at` against every public reader, plus the Home trigger, codes, the admin log and the new kinds (`src/lib/usernames-and-states.test.ts`, 22 tests).
- [~] **Commit session 3:** `dfb8a33` on `cloudflare-port`, pushed to GitHub, 11 Nov 2026.
- [~] **Run 0019 on staging, deploy, and check there** (11 Nov 2026):
  - [x] Netlify auto-publishing locked for the old `imprint-qr` site, so merging into `main` can't replace it (done by you, 11 Nov 2026).
  - [x] Pull request `cloudflare-port` → `main`: #12, merged by you at 22:31 on 11 Nov 2026 (`ce09bdb`). `main` now has the Cloudflare workflows and no Netlify files.
  - [~] **Migration 0019 applied to the staging database by Claude from this computer, at your request** (22:40), after the Deploy workflow hadn't migrated it within about 10 minutes of the merge. Database: Postgres 18.6, now 14 migrations applied, 0 pending; both existing accounts got registry rows and history, 8 brand names reserved, `rate_limits` cleared.
  - [~] **Deployed to staging by Claude** as `f704c015` (same code as `main`).
  - [~] **Checked on staging:** new sign-up `@smoke-s3-nov11` showed both secrets, owns its registry row, has its `assigned` history, recovery key and `active` state, and its contact page answers 200; the picker says "taken" for `smoke_nov11` and `smoke-s3_nov11` (separator swaps), "reserved" for `identicuzz` and `adm1n`, available for a new name; `@smoke-nov11` (made before 0019) still locks, unlocks and gets "Welcome back".
  - [ ] **Why the GitHub Deploy workflow didn't migrate:** not known yet (no access to the private repo's Actions from here). Look at the Actions tab: CI and Deploy runs for `ce09bdb`. Most likely the environment secrets below. If it runs later, it finds 0019 applied and redeploys the same code: harmless.
  - [ ] **GitHub environment secrets** for the Deploy workflow, in both the `staging` and `production` environments: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL_DIRECT` (the direct Neon address). Not visible from here; you check them in GitHub → Settings → Environments.
  - [~] Claude checked staging (11 Nov 2026, see "Checked on staging" above): the new version is live, sign-up and the username picker work.
- [ ] **Production:** after staging is checked, same order.

**How to check it yourself** (once it's on staging; locally now with `npm run dev -- --port 8090`):
1. Sign up a new account: it works as before (both secrets shown).
2. Pick usernames: an existing one with `-`/`_` swapped (e.g. `tester_two`) says "taken"; a new one is available.
3. Everything else in the studio and My creations behaves as before: save, edit, delete a page, Lock, unlock.

Suspension and deletion have no buttons yet (sessions 5 and 6), so those states can only be tried by editing the database.

**Session log:** typecheck clean; 466 tests pass (22 new); lint has no new warnings; production build and public-bundle check pass. Local Docker database: 0019 applied over two existing accounts (both backfilled as owned, with history); new sign-up `@tester-two` got its registry row, history and recovery key; suspending it took its page and vCard offline (404), kept sign-in working, refused saving with the suspended message; the deleting state did the same; clearing both brought the page back; a held name read as "taken" in the picker. One existing test was narrowed (`org-claims.test.ts` now checks only 0015's rename rows), since 0019 adds history rows.

## Session 4 — 16 Nov 2026: Home pages at `/@name` and permanent QR codes

Master plan phase 3, page half, with the `/@name` change (landing.md D4). **Committed as `67d8512`, pushed to GitHub (`cloudflare-port`), and deployed to staging as `ad39396d`** (16 Nov 2026). **No migration** (it uses 0019's tables). **Not on production yet.** Checked locally (unit tests, PGlite, Edge against the dev server) and on staging.

- [~] **`/@name` route** (`src/routes/@{$username}.tsx`): the name's shape is checked before any query; lookup by `username_key`; another spelling gets a 301 to the stored one (`/@Home_Tester?s=q&utm_source=ig&next=…` → `/@home-tester?s=q&utm_source=ig`, everything else dropped); `Cache-Control: no-store`; indexed only when live and the owner allows it, with a canonical link and `ProfilePage` data (`Organization` for a verified company); otherwise `noindex`. *Checked: local.*
- [~] **`/h/<code>` route** (`src/routes/h/$code.tsx`): opens the account's current Home page; canonical to `/@name` when indexable, else `noindex`; `no-store`. An erased account's code says "This page no longer exists" forever. *Checked: local (switching the Home page moves the code along; PGlite for the erased case).*
- [~] **Friendly 404s** for both routes, always a real 404 with `noindex` and `no-store`: "This page is not here" (unknown name or code), "Nothing here yet · @name hasn't set up a Home page yet" (no Home page), "This page is no longer available" (suspended, deleting, or a name held after an erase). *Checked: local.*
- [~] **Shared Link Hub component** `src/components/link-hub-page.tsx`, used by `/l/<id>`, `/@name` and `/h/<code>`.
- [~] **`setHomePage` / `setHomeIndexable`** (`src/lib/creations.functions.ts`, `src/lib/home-pages.ts`): the owner's own Link Hubs only; contact pages refused ("Contact pages stay private"); refused for read-only accounts; rate-limited. The Home code is made the first time a Home page is set, and never changes. `getLibrary` returns `home` (id, code, search setting). *Checked: PGlite, local.*
- [~] **QR codes:** the Home page's code encodes `<site>/h/<code>?s=q`, and it's shared as `/@name`. The page status says "This code always opens your Home page." or "This code always opens this page." *Checked: local, the studio's downloaded SVG matches `http://localhost:8090/h/gzr8byjm?s=q` module for module.*
- [x] **Studio UI** (confirmed by you on staging, 16 Nov 2026: "now it is working"): "Make this my Home page" under the page status of a saved Link Hub; in My creations a "Your Home page" card (its `/@name` address and "Hide from search engines"), a **Home** label on the page, "Make Home page" on other Link Hubs, and a Home-specific warning before deleting it. *Checked: local, desktop and phone width.*
  - **Redone 16 Nov 2026 at your request ("not exactly obvious how to make it a Home page"),** in `src/components/home-page-panels.tsx`. **Committed as `ca76018`, pushed, and deployed to staging as `dd94b032`.** *Checked: local, desktop and phone width (the design detector found nothing); and on staging with `@panel-smoke-nov16`: the studio offer, "Not now", making it the Home page, the "Your Home page" card in My creations, and `/@panel-smoke-nov16` answering 200.*
    - **Studio, no Home page yet:** a callout under the saved Link Hub, "Make this your Home page", explaining why (one address for your bio, business cards and email signature; its QR code never changes, and printed codes follow if you switch), the address itself set large (`identicuz.com/@name · Not set up yet`), a primary "Make this my Home page" button and "Not now". It waits until a new account's passcode and recovery key are put away. "Not now" shrinks it to one line ("No Home page yet: /@name shows nothing") with the button still there, on that device.
    - **Studio, another page is the Home page:** one line with "Make this my Home page instead".
    - **Studio, this page is the Home page:** "This is your Home page at identicuz.com/@name" with Copy link.
    - **My creations, no Home page yet:** "Give @name a public Home page" with the same reason and address; one button ("Make “Title” my Home page") with one Link Hub, or a choice of Link Hubs and "Make it my Home page" with several; a note that contact pages stay private.
    - **My creations, Home page set:** "Your Home page" with the live address, Copy link, Open and "Hide from search engines"; every other Link Hub gets a "Set as Home" button in its row (the small text link is gone).
    - **Fixed on the way:** the studio didn't learn about Home settings after a brand-new account was made, so it couldn't offer a Home page until the next visit.
- [~] **`/l/<id>`:** canonical to `/@name` when it's an indexable Home page, otherwise `noindex`. **This changes production once deployed:** Link Hubs that aren't a Home page stop being indexed by search engines (master plan D11). *Checked: local.*
- [~] **Verified company badge on `/@name`** (protected-names.md §5). *Checked: local.*
- [~] **New-owner banner:** "@name has a new owner since 14 Nov 2026" for 30 days after a name changed hands. Nothing can change hands yet, so it was checked by editing the database. *Checked: unit tests, local.*
- [~] **Analytics:** each visit records `entry`: `page` (`/l/`), `username` (`/@name`) or `code` (`/h/`). *Checked: local, three visits recorded on the Home page as username/link, code/qr and page/link.*
- [~] **Commit session 4:** `67d8512` on `cloudflare-port`, pushed to GitHub, 16 Nov 2026. Not merged into `main` yet.
- [~] **Deployed to staging** by Claude as `ad39396d` (staging database already in step: 14 applied, 0 pending). **Checked on staging** with a new account `@home-smoke-nov16`:
  - studio: "Make this my Home page" turns the status into "This code always opens your Home page."; the downloaded QR code encodes exactly `https://staging.identicuz.com/h/kvy5tbst?s=q`
  - My creations: Home card with `staging.identicuz.com/@home-smoke-nov16`, Home label, Home delete warning, "Hide from search engines" saved
  - `/@home-smoke-nov16`: `noindex` while hidden; once allowed, canonical + ProfilePage data; always `no-store`
  - `/h/kvy5tbst?s=q` and `/l/<id>`: canonical to `/@home-smoke-nov16`
  - `/@Home_Smoke_Nov16?s=q&utm_source=ig&next=…` → 301 to `/@home-smoke-nov16?s=q&utm_source=ig`
  - `/@smoke-nov11` (no Home page): 404 "Nothing here yet"; unknown name and code: 404 "This page is not here"
  - `studio.staging.identicuz.com/@…` → 301 to `staging.identicuz.com/@…`
  - visits recorded as username/link, code/qr (the `?s=q` marker removed from the address bar), page/link
- [ ] **Production:** after staging is checked.

**Notes for later sessions:**
- Session 6's erase step must set the held name's `reason` to `deleted`: that's how `/@name` tells "no longer available" from "not here".
- An erased account's Home code keeps its row with no owner (0019 never deletes codes), so printed codes say "no longer exists" forever.

**How to check it yourself** (once it's on staging; locally with `npm run dev -- --port 8090`):
1. Save a Link Hub, then press "Make this my Home page" under the page status. The line changes to "This code always opens your Home page."; download the QR code and scan it with a phone: it opens `/h/<code>`, which shows your page.
2. Open `identicuz.com/@yourname` (or `/@YourName`: it moves to the right spelling).
3. In My creations: the "Your Home page" card, the Home label, "Make Home page" on another Link Hub (the QR code you printed now opens that one), "Hide from search engines".
4. Try `/@someone-without-a-home-page` and `/@nobody-at-all`: "Nothing here yet" and "This page is not here".

**Session log:** typecheck clean; 484 tests pass (17 new in `src/lib/home-pages.test.ts`, plus `neverCached` host tests; two existing tests updated for the new `entry` field); lint has no new warnings; production build passes; public pages load 224.9 KB gzipped (was 223.0), with no studio-only code. One bug found and fixed while checking: the `/@name` redirect carried every query parameter along (the router merges them); it now builds the address from the stored name and the kept tags only. The local dev server Claude Code stopped on 16 Nov had left its server process running; Claude stopped that old process before starting a fresh one, and stopped the fresh one after the checks.

## Session 5: reports, takedown and the admin foundation

Master plan phase 3, admin half. Extends the existing `/admin` and `src/lib/admin.server.ts`.

- [ ] **Report link** on every public page: small form, rate-limited by hashed IP, always the same reply, no reporter identity stored.
- [ ] **Admin:** search by username, library id or code; account summary (state, pages, last 20 security events, open reports; never secrets).
- [ ] **Admin actions:** suspend/unsuspend with a reason (pages offline, studio read-only, login still works), lock all devices, resolve a report, reclaim a username (row becomes `reserved`, owner keeps the account). Each needs the passcode again and writes `admin_actions` **and** the user's `security_events`.
- [ ] **Image cache purge** on suspension: `Cache-Tag: lib-<id>` on `/i/<id>`, purge through Cloudflare's API with `IMPRINT_CF_PURGE_TOKEN` (check at build time whether tag purge reaches Cache API entries; else purge by URL).
- [ ] **Tests:** non-admins get 404 on `/admin` and every admin server function; `admin_actions` refuses UPDATE/DELETE in SQL.

## Session 6: account deletion and the hourly job

Master plan phase 4.

- [ ] **`requestAccountDeletion`:** passcode step-up + typed username (or `DELETE`); refused during a recovery freeze; sets `erase_after = now() + 7 days`, signs out every device, logs `deletion_requested`, purges images.
- [ ] **`cancelAccountDeletion`:** unlocking during the 7 days offers to cancel; logs `deletion_cancelled`; suggests a new passcode.
- [ ] **Delete account UI** in My creations, plus the "pending deletion, cancel" state.
- [ ] **Hourly Cron Trigger** (`scheduled()` in `src/server.ts`, `src/lib/jobs/*.ts`, 20-second budget, small batches).
- [ ] **Erase step:** username `held` for 90 days (or straight back to `available` if it was never live), `released` event, rate-limit rows removed, `libraries` row deleted, R2 objects deleted, image cache purged. Company handles go back to the protected list.
- [ ] **Housekeeping step:** old `rate_limits`, `page_events` over 13 months, expired challenges and email recoveries, R2 orphan sweep. Remove the random 2% cleanups.
- [ ] **Uptime heartbeat** pinged by each run.
- [ ] **Tests:** with the clock moved forward, everything about the account is gone, the code survives with no owner, the name is held, and a second run changes nothing.

---

## Later (not part of this push)

- **Billing and the paywall** (master phases 5–6): Stripe, `library_access` version 2, `unpaid`/`lapsed`/`grace` states, the $10,000 company-name invoice.
- **Passkeys** (master phase 7): unblocked now that the domain is final (`rpID = identicuz.com`). Could move earlier if you want it before billing.
- **Fill in domains for ~350 protected companies** (`review.md`).
- **Username monetization** (master phase 8): deferred.

## Plan housekeeping

- [ ] **Bring the plans in line with the 5 Nov decisions** (D4 done in session 1): master-plan §5 and phase 3 still say `/cozimo` instead of `/@cozimo`; reserved_usernames.md §5 still says billing 0017 / admin 0018 (now 0020 and admin is inside 0019); usernames.md still describes `username_holds`.

---

## Next up

**Now (you):** try the Home page prompts on https://studio.staging.identicuz.com (for example with `@cozimo`: open your Link Hub in the studio, or My creations), and check sessions 1, 3 and 4 there.

**Also waiting for you:** the GitHub Actions run and environment secrets; resetting the Neon password. Then: merge `cloudflare-port` into `main` and deploy production by hand (migration 0019 first, then the code).

**After that: session 5**, reports, takedown and the admin foundation.

**Must come back to:** session 2 (see IMPORTANT at the top).
