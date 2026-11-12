# Passcode security: findings, and the plan for rotation, recovery and second factors

> **Superseded where it conflicts by `plans/master-plan.md` (26 Oct 2026).** That plan holds the build order, migration numbers and decisions. Section 13 there lists what changed from this plan.

## Status (19 Oct 2026)

**Built and verified:**
- **Phase A** (step-up rotation, pepper with lazy upgrade, recovery key, security events, retry fix)
- **Phase C** (optional email), switched off in production until Resend is configured

**Verification:**
- `npm run typecheck` is clean.
- 218/218 unit tests pass, including `src/lib/account-security.test.ts`.
- A 32-step browser run against `npm run dev` passed. It covered account creation, the recovery key, rotation across two devices, recovery by key, and email confirm, request, schedule and cancel.

**Phase B (passkeys) is set aside until the domain is bought.**

**Changes from the plan below:**
- The recovery key is 25 characters (125 bits) in five groups of five.
- **Email:**
  - One address per account. A verified address must be removed before another is added.
  - The address isn't unique across accounts, so a stranger can't learn that an address is registered.
- **Recovery:**
  - Unlocking with the passcode also cancels a pending email recovery.
  - Email recovery lives in its own `email_recoveries` table.
- **Migrations:** `0008_account_security.sql` and `0009_account_email.sql`. Passkeys will take the next free number.

**Before deploying:** set `IMPRINT_PASSCODE_PEPPER` (32+ random characters, **never change it**) in Netlify. Production unlock fails closed without it.

**Email go-live:** set all three: `RESEND_API_KEY`, `IMPRINT_MAIL_FROM` (on a domain verified in Resend), and `IMPRINT_EMAIL_KEY` (32+ characters).

### Setting the secrets in Netlify
1. **Generate a value locally:**
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
   That gives 43 random characters. Use a separate run for each secret.
2. **Add it to Netlify.** In the Netlify UI, open the site, then **Project configuration → Environment variables → Add a variable**.
   - Key: `IMPRINT_PASSCODE_PEPPER`
   - Tick **Contains secret values**.
   - Scope: at least **Functions** (it's read at runtime). Builds don't need it.
   - **Use the same value in every deploy context** (Production, Deploy Previews, Branch deploys). Different values would fail every passcode in any context that shares the same database.
   - Or, with the Netlify CLI linked to the site: `netlify env:set IMPRINT_PASSCODE_PEPPER "<value>" --secret`
3. **Save a copy in your own password manager.** If the value is lost or changed, every passcode, recovery key and email check stops matching, and no one can unlock.
4. **Redeploy.** Environment variables only reach functions on the next deploy.
5. **Check it works:**
   - Unlock an existing account on production. The first unlock moves it from the old hash to the peppered one.
   - Check the function logs for `[secrets] … dev-only value`. That warning only appears in dev; in production a missing pepper makes unlocking fail with "Creations are unavailable right now."

`IMPRINT_EMAIL_KEY` is set the same way when email goes live. If that key is lost, users only need to re-add their email; passcodes are unaffected.

## How the whole flow works, once all phases are built

**Signing up and signing in.**
- **Signing up** creates an account (your username) and shows a passcode once, which the browser can save to its password manager. The app then suggests three optional extra layers, none of which ask who you are:
  - a **recovery key**, saved on paper or in another app
  - a **passkey**, which lives in your phone's or computer's password manager, and from which Imprint only keeps a public key
  - a **confirmed email**, stored encrypted, for alerts and a last way back in
- **Unlocking** works with the passcode, or with a passkey (no typing). It gives that device a 7-day session.
- **Every request** checks the session against the account's current version. Bumping that version signs out every device at once, which happens on "Lock on all devices", on replacing the passcode and on any recovery.

**Sensitive actions need fresh proof.** Replacing the passcode, making a new recovery key, adding or removing a passkey, and adding or removing the email all ask again for proof that you're the owner, not just a signed-in browser.
- The proof is the current passcode, or a passkey.
- Once an account has a passkey, removing a passkey or changing the email accepts **only a passkey**. A stolen passcode alone can then never strip an account's stronger factors or lock the owner out.
- When you replace the passcode, the old one stops working immediately and all your other devices are signed out. Your pages, recovery key, passkeys and email stay.

**If you lose access, recovery goes from strongest to weakest:**
1. **A passkey** simply signs you in. You then replace the passcode as usual.
2. **The recovery key with your username** immediately sets a new passcode and a new recovery key, and signs out every device.
3. **A confirmed email** sends a link that's valid for an hour. Opening it starts a **72-hour wait**: an alert goes to the inbox and a warning shows on every signed-in device. Unlocking with the passcode or a passkey in that window cancels it. Only after the wait can the link set a new passcode and key.

**After a key or email recovery:**
- High-value actions are frozen for 72 hours: changing the email or passkeys, and later transferring or selling a username and deleting the account.
- If someone else did the recovery, the real owner can still sign in with a passkey during the freeze and take the account back. They replace the passcode and recovery key, and remove the intruder's access.

**Every change is recorded.** It appears under Recent activity in My creations and, when an email is confirmed, is also emailed. The owner learns about anything they didn't do.

**What a thief can and can't do, by what they stole:**
- **A passcode alone:** they can unlock until the owner replaces it. They can't remove passkeys or change the email once a passkey exists.
- **A forgotten, still-unlocked browser:** they can't replace the passcode or change any factor, because those need the passcode or a passkey.
- **A leaked database:** it holds only peppered hashes and encrypted emails, so it can't be used to guess passcodes or read addresses without the server's secrets.
- **The email inbox:** they still face a 72-hour, cancellable wait, with alerts to the owner.

---

## Context

Usernames will soon carry money (`plans/usernames.md`), so taking over an account becomes profitable. You asked four things:
1. Can a new passcode be created and still open the existing data?
2. When the passcode is rotated, is the old one really dead?
3. How does recovery work?
4. Should auth move to Better Auth or WorkOS?

The goal is secure access, easy rotation and a real recovery path, while asking users for as little personal data as possible.

**Decisions taken:**
- Extend the current passcode system. No port to Better Auth or WorkOS.
- Factors: passkeys, a recovery key, and optional email.
- Scope: hardening plus recovery.

**Build now (19 Oct 2026):**
- **Phase A in full.**
- **Phase C built and ready,** but switched off until `RESEND_API_KEY` and the domain exist. The email UI hides itself, and no mail is sent.
- **Phase B (passkeys) set aside** until the domain is bought.
- **First step:** copy this plan to `plans/account-security.md`.
- **Migration numbers:** with B deferred, the migrations are `0008_account_security.sql` (A) and `0009_account_email.sql` (C). Username work moves to 0010 or later.

Everything below was checked in the code on 19 Oct 2026.

---

## 1. Findings: how it works today

**Account and data.**
- An account is one `libraries` row with `id`, `code_hash` (unique), `username` and `session_version`.
- All data (`creations`, `images`, `page_events`) is keyed by `libraries.id`, **not by the passcode**.

**Passcode.**
- 80 random bits (16 Crockford base32 characters), generated on the server (`src/lib/library.ts:16`).
- Stored as `SHA-256("imprint-passcode:"+code)`, which is also the lookup key.

**Unlock** (`src/lib/creations.functions.ts:462`).
- The passcode alone finds the account; the username is optional.
- Limited to 10 a minute and 50 a day per IP.

**Session** (`src/lib/session-token.ts`, `src/lib/session.server.ts`).
- The cookie `__Host-` is an HMAC over `libraryId.sessionVersion.expiresAt`, with a fixed 7-day expiry.
- `session_version` is re-checked in the database **on every request**.

**Q1: Does a new passcode open the existing data? Yes.**
`replacePasscode` (`src/lib/account.functions.ts:164`) overwrites `code_hash` on the same row, so the new code opens the same pages, images and stats.

**Q2: Is the old passcode disabled? Yes, immediately.**
- Its hash is overwritten, with no history kept, so unlocking with it fails.
- The same `UPDATE` bumps `session_version`, so every other device's cookie fails on its next request.
- The rotating device gets a fresh session.

**Q3: Recovery? There is none.**
- A lost passcode with no signed-in device means the account and its username are lost for good.

**Better Auth in the repo is dormant.**
- `src/lib/auth/*` is a "Sign in with Grok" template scaffold.
- `VITE_AUTH_ENABLED=false`, no `/api/auth` route is mounted, nothing in the app imports it, and its tables were never applied.

### Gaps

| # | Gap | Severity once names have value |
|---|---|---|
| G1 | **Rotation needs only a session, not the passcode.** A still-unlocked or stolen browser session can rotate the passcode and lock the owner out forever. | Critical |
| G2 | **First to rotate wins.** Whoever learns the passcode can rotate before the owner does, and nothing can undo it. | Critical |
| G3 | **No recovery at all.** | High |
| G4 | **No server secret (pepper) in the hash.** After a database leak, each guess is tested against all accounts at once. With 1M accounts, roughly 2^60 SHA-256 operations finds one passcode, which is days on a rented GPU cluster. | Medium |
| G5 | **No security alerts or history.** Rotation and "lock all devices" leave no trace for the owner. | Medium |
| G6 | **No step-up confirmation** for sensitive actions (also needed later for deletion and name transfers). | High |
| G7 | **The `replacePasscode` retry swallows any database error** (`catch { continue }`). | Low |

**Why not Better Auth or WorkOS:**
- **WorkOS** identifies users by email and keeps their data with a vendor.
- **Better Auth** needs a non-null, unique `user.email` (so you'd store placeholders) and has no passcode-only login. It would also replace a sound session system.
- **Its passkey plugin is built on SimpleWebAuthn,** which we use directly instead.

---

## 2. Target model (after this plan)

| Factor | Who holds it | What it can do |
|---|---|---|
| **Passcode** | the user | Unlock. Rotating it needs proof (below). |
| **Passkey** (0..n) | the user's device or password manager | Unlock without the passcode, and act as proof for any sensitive action |
| **Recovery key** (one at a time) | printed or downloaded | Reset the passcode when it's lost |
| **Email** (optional, verified) | the user's inbox | Security alerts, and last-resort recovery after a 72-hour wait |

**Proof (step-up) rules.**
- Rotating the passcode, generating a new recovery key, adding or removing a passkey, and adding or removing an email each require one of these:
  - the **current passcode**
  - a **passkey**
- Once an account has a passkey, **removing a passkey or changing the email requires a passkey**. This fixes G2: a stolen passcode alone can't take a passkey-protected account.

**Rotation semantics (unchanged where already correct).**
- On rotation, the old passcode dies at once, every other device is signed out, and the data stays.
- Passkeys, the recovery key and the email are separate factors and **survive** a rotation.

**After any recovery** (key or email):
- `session_version` is bumped and the used key is burned.
- A `recovery_used` event is recorded, and an alert email is sent if an email is set.
- `libraries.value_frozen_until = now() + 72h` blocks the high-value actions: removing a passkey, changing the email, and later name transfer, sale and account deletion.
- A passkey holder can still sign in during the freeze and rotate the passcode and recovery key again. That is the owner's counter-move if someone else used the recovery.

---

## 3. Implementation

### Phase A: hardening plus the recovery key (no new domain needed, ship first)

**Migration `netlify/database/migrations/0008_account_security.sql`.**
- **Numbering:** it takes 0008, so the username migration in `plans/usernames.md` becomes 0009. Update that plan. Applied migrations can't be edited.
- Changes:
  - `libraries.code_hmac text unique` (nullable). `code_hash` becomes nullable and is phased out by the lazy upgrade.
  - `libraries.value_frozen_until timestamptz`
  - `recovery_keys(library_id text primary key references libraries on delete cascade, key_hmac text not null unique, created_at timestamptz not null default now())`
  - `security_events(id bigserial primary key, library_id text not null references libraries on delete cascade, kind text not null check (kind in ('passcode_replaced','all_devices_locked','recovery_key_created','recovery_used','passkey_added','passkey_removed','email_added','email_removed')), created_at timestamptz not null default now())`, with an index on `(library_id, created_at desc)`
  - `auth_challenges(id text primary key, library_id text references libraries on delete cascade, purpose text not null, challenge text not null, expires_at timestamptz not null)`: single-use WebAuthn and email tokens. Created now, so phases B and C need no schema change for challenges.

**Pepper (G4): `src/lib/library.ts`.**
- Add `passcodeHmac(normalized, pepper)`, which is HMAC-SHA256 through Web Crypto.
- The pepper comes from `IMPRINT_PASSCODE_PEPPER` (at least 32 characters). Production fails closed if it's missing, mirroring `secret()` in `session.server.ts:225`.
- Read it in a new `src/lib/secrets.server.ts`, which also serves the recovery and email keys.
- The same HMAC (with a different label prefix) hashes recovery keys.

**Unlock: `unlockLibrary` in `creations.functions.ts`.**
- Look up `code_hmac` first, then fall back to `code_hash`.
- On a legacy hit, run `update … set code_hmac = $1, code_hash = null` in the same request. The plaintext is only available at that moment.
- Error messages and limits stay unchanged.

**Step-up (G1, G6): new `src/lib/step-up.server.ts`.**
- `verifyStepUp(sql, libraryId, proof: { passcode } | { passkey: AuthenticationResponseJSON, challengeId })` throws a generic "That passcode isn't right" message.
- A passcode proof runs under `enforceLimit("step-up", …, libraryId)` plus the IP unlock limits.
- Only passcode proofs exist in phase A; the passkey branch is added in phase B.

**`src/lib/account.functions.ts`.**
- `replacePasscode` takes `{ proof }`, calls `verifyStepUp`, writes `code_hmac` and records `passcode_replaced`.
- **G7:** retry only on Postgres `23505`, and rethrow anything else.
- `lockAllDevices` records `all_devices_locked`.
- New functions:
  - `createRecoveryKey({ proof })`: 128-bit key shown as 26 Crockford characters in groups. It upserts `recovery_keys`, which replaces any old key, and returns the key once.
  - `recoverWithKey({ username, recoveryKey })`: a public endpoint.
    - same-origin check, the unlock IP limits, plus a per-username limit
    - looks up by `key_hmac` and requires the username to match, with the same error as a wrong passcode
    - **in one transaction** (needs the `sql.transaction` helper in `src/lib/db.ts`, already planned in `plans/usernames.md`; build it here first):
      - a new passcode
      - `session_version + 1`
      - a new recovery key
      - `value_frozen_until`
      - the `recovery_used` event
    - It starts a session and returns `{ passcode, recoveryKey }` to show once.
  - `getSecurityState()`: whether a recovery key exists, the passkey list (phase B), whether an email is set (phase C), the last 10 events and `value_frozen_until`.
- `DB_LIMITS` in `src/lib/rate-limit.ts` gains `stepUp`, `recover` and `recoverPerUser`.

**UI.**
- `src/routes/library.tsx`:
  - "Get a new passcode" now asks for the current passcode first.
  - A "Lost your passcode?" link on the unlock form leads to a username + recovery key form.
  - A new **Security** section: recovery key status (create or replace), recent security events ("Passcode replaced · 2 days ago"), and the freeze banner.
- `src/components/studio/page-status.tsx`:
  - Generalize `PasscodeCallout` so it can also show a recovery key, with the same copy, download and print options and the "I saved it" confirmation.
  - After account creation, nudge the user to create a recovery key.

### Phase B: passkeys (after the final domain is set)

**Precondition: the final domain.**
- A passkey is bound to its RP ID (the domain). Passkeys made on `imprint-qr.netlify.app` will **not** work on the new domain.
- Ship this phase only after `VITE_PUBLIC_SITE_URL` is the final domain, matching decision 1 in `plans/usernames.md`.
- `RP_ID` and the expected origin are derived from that URL; local dev uses `localhost`.

**Dependencies:** `@simplewebauthn/server` and `@simplewebauthn/browser`, pinned to an exact current v13.x.

**Migration `0010_passkeys.sql`:**
- `libraries.webauthn_user_id text unique`: random, never the library id, created when the first passkey is added.
- `passkeys(id text primary key /* credential id */, library_id … on delete cascade, public_key bytea not null, counter bigint not null, transports text, name text, created_at, last_used_at)`

**Server: `src/lib/passkeys.functions.ts`.** Every challenge is stored in `auth_challenges` with a 5-minute expiry and deleted on use.
- `startPasskeyRegistration({ proof })` / `finishPasskeyRegistration`
  - needs a session plus step-up
  - discoverable credential (`residentKey: 'required'`), `userVerification: 'required'`
  - records `passkey_added`
- `startPasskeySignIn` / `finishPasskeySignIn`
  - no username needed
  - checks the credential's counter, then `startSession`
- `removePasskey({ id, proof })`
  - once a passkey exists, the proof must be a passkey
  - refused during `value_frozen_until`
  - records `passkey_removed`
- `startStepUpAssertion`: an assertion challenge that `verifyStepUp` consumes through its passkey branch.

**UI:**
- "Unlock with a passkey" on the unlock form, plus conditional UI (`autocomplete="username webauthn"`).
- Passkey list, add and remove in the Security section.
- Step-up prompts offer "Use passkey" when one exists.

### Phase C: optional email (after the domain and an email provider)

**Storage (minimal and encrypted).**
- `account_emails(library_id text primary key references libraries on delete cascade, email_hmac text not null unique, email_enc text not null, verified_at timestamptz)`
  - `email_hmac`: a peppered HMAC of the normalized email, used for lookup
  - `email_enc`: AES-256-GCM under `IMPRINT_EMAIL_KEY`, used only to send mail
  - The plaintext email is never stored or logged.

**Sending.**
- A small `src/lib/mail.server.ts` that calls the Resend HTTP API with `fetch` (`RESEND_API_KEY`, no SDK).
- It needs SPF and DKIM DNS records on the new domain.
- If the key is missing, mail is a no-op in dev; in production the email features hide themselves.

**Flows.**
- `addEmail({ email, proof })`:
  - sends a 6-digit code and stores its hash in `auth_challenges` (15 minutes, 5 tries)
  - `verifyEmail({ code })` sets `verified_at` and records `email_added`
- **Alerts:** `recordSecurityEvent` also sends a short email for `passcode_replaced`, `recovery_used`, `passkey_*` and `email_*`, when a verified email is set.
- **Last-resort recovery:**
  - `requestEmailRecovery({ username, email })` always gives the same answer, so nobody can probe which accounts exist.
  - On a match it emails a link holding a 128-bit single-use token.
  - Opening the link **schedules** a recovery 72 hours out and emails "Recovery requested. Not you? Sign in to cancel."
  - Any signed-in session or passkey sign-in can cancel it.
  - After 72 hours, the link page completes it with the same transaction as `recoverWithKey`.
  - The waiting period is needed because email is the weakest factor (inbox and SIM takeovers).
- `removeEmail({ proof })`: once a passkey exists, the proof must be a passkey; refused during a freeze.

---

## 4. Critical files

- **Modify:**
  - `src/lib/account.functions.ts`
  - `src/lib/creations.functions.ts` (`unlockLibrary`)
  - `src/lib/library.ts`
  - `src/lib/rate-limit.ts` (`DB_LIMITS`)
  - `src/lib/db.ts` (`transaction`)
  - `src/routes/library.tsx`
  - `src/components/studio/page-status.tsx`
  - `package.json` (deps, test list)
  - `plans/usernames.md` (migration renumbering)
- **New:**
  - `src/lib/step-up.server.ts`
  - `src/lib/secrets.server.ts`
  - `src/lib/security-events.server.ts`
  - `src/lib/passkeys.functions.ts`
  - `src/lib/mail.server.ts`
  - migrations `0008` / `0010` / `0011`
- **Reuse:**
  - `enforceLimit` and `assertSameOrigin` (`src/lib/guard.server.ts`)
  - `allowRequestDb` (`src/lib/rate-limit.ts`)
  - `startSession` and `getSession` (`src/lib/session.server.ts`)
  - `generatePasscode`, `formatPasscode` and `normalizePasscode` (`src/lib/library.ts`; the recovery key reuses the alphabet and formatting)
  - `readEnv` and `isProduction` (`src/lib/env.server.ts`)
- **Untouched:** `src/lib/auth/*` (the dormant scaffold).

## 5. Verification

**Checks:** `npm run typecheck`, `npm test` (add the new test files to the list), `npm run lint`.

**PGlite tests** (style of `src/lib/rate-limit.test.ts` and `creations.test.ts`, every migration applied):
- **Rotation:**
  - `replacePasscode` without proof, or with a wrong passcode, is refused and rate-limited
  - with proof, the old passcode fails to unlock and an old session token fails `getSession`
  - the data stays reachable with the new code
- **Legacy upgrade:** a `code_hash`-only account unlocks, then has `code_hmac` set and `code_hash` null, and unlocks again.
- **Pepper:** a different pepper gives a different hash, and production with no pepper throws.
- **Recovery key:**
  - it works once, burns, issues a new key, bumps the session version and sets the freeze
  - a wrong username with the right key fails with the generic error
  - per-username and per-IP limits apply
- **Passkeys** (SimpleWebAuthn test fixtures, or verification mocked at the library boundary): challenge single-use and expiry, counter check, and removal refused with passcode-only proof once a passkey exists.
- **Email:**
  - the request answers identically for unknown accounts
  - recovery can't finish before 72 hours, and a cancel voids it
  - `email_enc` round-trips and the plaintext never appears in the row

**Manual:** run `npm run dev`, then go through:
1. Create an account and save the passcode. Create a recovery key.
2. On a second browser, unlock. On the first, rotate the passcode (asks for the current one). Confirm the second browser is signed out, the old passcode fails and the new one works.
3. Use "Lost your passcode?" with the recovery key: you get a new passcode and key, and the freeze banner shows.
4. **Phase B:** enrol a passkey with the Chrome DevTools WebAuthn emulator, unlock with it, and try to remove it using passcode-only proof (it's refused).
