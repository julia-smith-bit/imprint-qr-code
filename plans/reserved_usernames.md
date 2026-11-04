# Reserved usernames and the Identicuz rename: what changed (2026-11-03), and what it means for the other plans

The full design is in `plans/protected-names.md`. This file covers two things:
- **§1–4:** what was built and changed in the app.
- **§5:** what that changes in each of the other plans, so they stay aligned. The plan files named there were updated to match.

Status: **built and tested locally, not committed or deployed.**

---

## 1. Decisions

| Topic | Decision |
|---|---|
| App name | **Imprint → Identicuz** in everything people see. Internal identifiers keep `imprint` (§2). |
| Username format | `a-z 0-9 - _`, **3–30** characters, starts with a letter, one separator at a time, never at the end. |
| Uniqueness | Hyphens and underscores don't count. `@john-doe`, `@john_doe` and `@johndoe` are **one** name, for everyone. |
| Protected names | The **S&P 500** (all 500 companies), their main **brands**, and about **150 extras** (AI labs, global brands, platforms, competitors): 655 companies, 1,188 handles. |
| Common words | Both the bare and the qualified forms are reserved (`@ball` and `@ball-corp`), so squatters get neither. |
| Who gets a protected name | Only the company itself: it proves a work email and a DNS record on its domain, then an admin reviews. |
| Price | **$10,000 per handle**, one-time, invoiced after approval. Nothing is charged if a request is rejected. |
| Grant-only names | The database also stores 2-character and digit-first names (`@3m`, `@hp`, `@ge`), but only an admin grant can create one. |

---

## 2. The rename (Imprint → Identicuz)

**Changed**
- The app title, Open Graph tags and manifest.
- Page titles, the studio wordmark, the missing-page wordmark, "Powered by".
- All copy: studio, My creations, security panel, onboarding tour, theme description.
- Email subjects and bodies.
- Downloaded files: `identicuz-passcode.txt`, `identicuz-recovery-key.txt`, `identicuz-<page>-<days>d.csv`.
- The password-manager label `@user · Identicuz`.
- The link-preview User-Agent `IdenticuzPreview/1.0; +https://identicuz.com`.
- `package.json` name, and code comments.

**Kept on purpose** (renaming any of these would break data or sign people out)
- Hash labels `imprint-passcode`, `imprint-recovery`, `imprint-email*`.
- `IMPRINT_*` environment variables.
- Cookies `__Host-imprint_session` and `imprint_lib`.
- The IndexedDB `imprint-drafts`, and the localStorage and tour keys.
- The dev-only fallback secrets.
- The Netlify site `imprint-qr.netlify.app`, which printed QR codes point to forever.
- Comments in migrations that are already applied, and `imprint.*` test fixtures.
- New internal labels use `identicuz-` (`identicuz-org-code`).

**Still to do:** set the display name in the `IMPRINT_MAIL_FROM` value to "Identicuz" when Resend goes live, and set the Stripe statement descriptor once billing exists.

---

## 3. Usernames and protected names

**Format** (`src/lib/username.ts`)
- `usernameProblem`: what a person may pick. It checks the format and the reserved names.
- `isStoredUsernameShape`: what the database holds (2–30 characters, may start with a digit). Unlock and recovery use this one, so the holder of a reserved, protected or grant-only name can always sign in.
- `usernameKey`: drops separators. Unlock, recovery by key, recovery by email and "is it taken" all compare by key.
- **Reserved now:** `identicuz` and `lyynki` were added (both also as prefixes), plus `verified`. Prefixes are checked on the key, so `identicuz-team` is caught too.

**Protected names**
- **Mapping rules** (`src/lib/company-handles.ts`): legal name → handles. "Adobe Inc." → `adobe`, `adobe-inc`; "Atmos Energy" → `atmos-energy`; "Coca-Cola Company (The)" → `coca-cola`, `the-coca-cola-company`, …
- **Data** (`data/protected-names/`):
  - `sp500.csv`: 503 rows taken from the PDF in `plans/`
  - `brands.json`: aliases, overrides, domains
  - `extras.json`
- **Generated files:** `src/lib/protected-names.data.ts` and `data/protected-names/review.md`, both written by `npm run build:protected-names`. `npm run check:protected-names` fails if either is stale.
- **Matching** (`src/lib/protected-names.ts`, server only):
  - exact, by key, with `0`→`o` and `1`→`l`
  - close: the name plus a role word (`adobe-support`, `realtesla`)
  - `checkUsername` returns `state: "protected"` with the company; `createAccount` and `claimUsername` refuse the name
  - the studio says: "@atmos_energy is reserved for Atmos Energy. Represent Atmos Energy? Pick another username for now, then request @atmos-energy in My creations."

**The company claim flow**
1. My creations → **Company name** (`src/components/company-name/company-name-panel.tsx`; `/library?claim=<name>` opens it prefilled). Hidden while email is off.
2. The requester gives the handle, their name and job title, and a work email. Free-mail domains are refused, and the email must be at a domain on file for the company if there is one. They tick "authorized".
3. They confirm the work email with a 6-digit code.
4. They add a DNS TXT record `_identicuz-verify.<domain>` = `identicuz-verify=<token>`, checked over DNS-over-HTTPS (`src/lib/dns.server.ts`).
5. An admin reviews the request on **`/admin`** (`src/routes/admin.tsx`).
6. The admin approves, then marks the invoice paid with its reference.
7. The admin grants the name. This requires that the account has a recovery key and a security email at the same domain.
8. The username changes, a "Verified · Adobe Inc." badge shows on the account's Link Hubs, and a security event plus email goes out.
9. **Withdrawing** a name (a chargeback or a dispute) restores the old username if it's still free and removes the badge.

**Admin rules**
- `IMPRINT_ADMIN_IDS` (`src/lib/admin.server.ts`) lists the admins.
- Everyone else sees the ordinary missing-page screen.
- Every action needs the admin's passcode again.

---

## 4. Database and code inventory

**Migrations**
- **`0015_username_format.sql`:**
  - the new username shape check
  - a unique, generated `libraries.username_key`
  - the **`username_events`** table (the one `usernames.md` §7 planned, with `renamed` and a `detail` column added)
- **`0016_org_claims.sql`:**
  - `org_claims`, `org_claim_events` (an append-only log), `verified_orgs`
  - two new `security_events` kinds: `company_name_granted`, `company_name_revoked`

**New files**
- `src/lib/company-handles.ts`, `protected-names.ts`, `protected-names.data.ts`
- `org-claims.ts`, `org-claims.functions.ts`, `admin.server.ts`, `dns.server.ts`
- `src/routes/admin.tsx`, `src/components/company-name/company-name-panel.tsx`
- `scripts/protected-names/build.mjs`
- tests: `company-handles.test.ts`, `protected-names.test.ts`, `org-claims.test.ts`

**Changed files:** `username.ts`, `account.functions.ts`, `email.functions.ts`, `creations.functions.ts`, `account-email.ts`, `account-security.ts`, `security-events.server.ts`, `rate-limit.ts` (`orgClaim`, `orgClaimDns`), `claim-username.tsx`, `security-panel.tsx`, `public-page.tsx`, `l/$id.tsx`, `library.tsx`, `package.json` (scripts).

**Environment**
- `IMPRINT_ADMIN_IDS` (server only).
- `DEV_DNS_ACCEPT=1`: local dev only. It makes the DNS check pass, and it's ignored when `isProduction()` is true.

**Verified**
- Typecheck is clean.
- 265 unit tests pass, including the migrations on PGLite and the full claim lifecycle.
- In the browser:
  - protected, close and ordinary names in the username picker
  - a request: the email code works, and DNS says the record is missing
  - `/admin` shows the missing page to a non-admin and the queue to an admin
  - an admin action with a wrong passcode is refused

---

## 5. What this changes in the other plans

### `plans/usernames.md` (Home pages, deletion, selling)
- **The `/@name` route** must:
  - accept the **stored** shape (`isStoredUsernameShape`)
  - look names up by **`username_key`**
  - redirect to the stored spelling: `/@John_Doe` and `/@johndoe` → `/@john-doe`
  
  This replaces "lowercase and compare".
- **`username_events` already exists** (migration 0015). Phase 1 must not create it again. Its `library_id` is already `on delete set null`, as the erase job needs.
- **Holds:** `username_holds` should be keyed by `username_key`, and checked by key, so a held `john-doe` also blocks `john_doe`.
- **Deletion:**
  - erasing an account cascades `org_claims` and `verified_orgs`
  - a company handle doesn't need the 90-day public hold, because it goes back to the protected list, which already blocks everyone; a hold is harmless if the job adds one anyway
- **Selling and transfers (phases 4–5):**
  - protected names can **never** be listed, sold, auctioned or transferred between users
  - a granted company name moves only through an admin
  - names Identicuz sells after a hold must also pass `protectedMatch`
- **The extra reserved names** in §7 (pricing, terms, blog, …) are still to add. `identicuz` and `lyynki` are done.

### `plans/payments.md` (billing, admin)
- **The admin console exists** at `/admin` (company-name reviews). Phase 2's "admin foundation" should extend that page and `src/lib/admin.server.ts`, not start a new one. The rules already in place: `IMPRINT_ADMIN_IDS`, the missing page for others, and a passcode on every action.
- **`admin_actions` still needs creating** in the admin migration. Claims log to their own `org_claim_events`.
- **Migration numbers move:** billing becomes **`0017_billing.sql`** and admin **`0018_admin.sql`** (they were 0013/0014).
  - 0015 and 0016 will be applied first.
  - Netlify keeps its own record of applied files, and we haven't confirmed that it applies a lower number added later. Taking the next numbers avoids relying on it.
  - 0013 and 0014 stay unused.
- **The $10,000 fee is a Stripe Invoice,** not a subscription:
  - card, ACH or wire, because companies pay by invoice and PO
  - `invoice.paid` → mark the claim paid
  - `charge.dispute.created` → withdraw the grant (`revokeClaim`)
  - until billing exists, the admin invoices by hand
  - no plan is needed to claim a company name
- **`pending_signups`** (a username held for 30 min during checkout) must check the protected list and `username_key` too, like `createAccount`.
- **The rebrand in §8** is done for the app. What's left: the mail sender display name and the statement descriptor.

### `plans/infrastructure.md` (Cloudflare, CI)
- **Migration move** (§4.7): `0015` and `0016` go along to `db/migrations/`, and `plans/protected-names.md` is one more file whose paths need updating.
- **`isProduction()` must be right on Workers** (§4.2's `APP_ENV`). Two things depend on it:
  - **email:** mail falls back to printing to the console outside production
  - **DNS:** `DEV_DNS_ACCEPT` would skip the DNS check outside production
  
  Set `APP_ENV=production`, and never set `DEV_DNS_ACCEPT` on staging or production.
- **Outbound fetch:** the app Worker calls `https://cloudflare-dns.com/dns-query` for the TXT check.
- **Edge rules:** Cloudflare Access on `/admin*`, which is already planned. Add the company-name request to the WAF rate-limiting rules and Turnstile list, next to account creation.
- **CI:**
  - run `npm run check:protected-names`
  - `npm test`'s first step, `node --test scripts/`, fails on Node 24, which won't take a folder; it's now `node --test "scripts/*.test.mjs"`
  - two auth-invariant tests need symlinks, so they fail on Windows without Developer Mode, but pass on Linux CI

### `plans/landing.md` (website)
- **Terms** need a "Protected names" section: the list, the fee, no refund after a grant, and withdrawal on a dispute or chargeback.
- **The `/usernames` page** should mention that company names are protected and how a company claims one ("Verified company name: $10,000 one-time").
- **Copy:** say "3–30 letters, numbers, hyphens or underscores" wherever username rules appear.
- **Profiles stay at `/@name`** (D4). Nothing about the website routes changes.

### `plans/mcp.md`
- **Never exposed to MCP:** company-name requests and anything on `/admin`, alongside username claim and release.
- **`get_account`** may return `verified_org` (the company name) for a verified account.
- **No change** to grants: they're keyed on `library_id`, so a rename doesn't affect them.

### `plans/ai_mascot(not_started).md`
- The architecture sketch said `identicuz.com/<username>`. Corrected to **`identicuz.com/@<username>`** (D4).
- A verified company's custom page shows the same Verified badge. The mascot's "Message @name" uses the stored spelling.

---

## 6. Open items (also in `plans/protected-names.md` §5)
- [ ] **Before deploying 0015:** check production for usernames that collide by key or match a protected name (read-only queries in protected-names.md §5). Run them in the Neon SQL editor for the Netlify Database: `netlify database connect --query` only reaches the local dev database.
- [ ] **Turn on Resend** for identicuz.com. Requests stay hidden until email works.
- [ ] **Set `IMPRINT_ADMIN_IDS`** on the deploy.
- [ ] **Fill in domains** for ~350 companies, listed in `review.md`. The reviewer confirms a domain on every claim regardless.
- [ ] **Review reserved common words and surnames** (`tyler`, `williams`, `cooper`, `delta`, `target`, …) and add any to `drop` in `brands.json`.
- [ ] **Re-run the build** when the S&P 500 list changes: replace `sp500.csv`, then run `npm run build:protected-names`. Names dropped from the index stay reserved only if they're kept in the CSV or moved to `extras.json`.
- [ ] **Commit,** then deploy to Netlify.
