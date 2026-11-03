# Identicuz paid plans: Creator, Pro and Abundance, a $1 trial, key login, admin and always-free accounts

## Context

Imprint is becoming **Identicuz** (renamed from the earlier working name Lyynki). `identicuz.com` serves the marketing website (a separate project, `plans/landing.md`) and the public pages; `studio.identicuz.com` serves the studio. The domain is bought the week of 2026-11-03. **Billing is built after the move to Cloudflare** (`plans/infrastructure.md`). You want:
- **three plans** through **Stripe directly** (§5.1): **Creator $6.99/mo, Pro $12.99/mo, Abundance $65.99/mo**, each also yearly at 10× the monthly price
- a **$1 / 7-day trial on Creator only**. It then renews at the Creator monthly or yearly price, whichever the person picked before checkout
- **no free plan**
- the existing key (passcode) login kept
- pages that **go offline after a grace period** when a subscription ends
- **admin / always-free accounts**, for testing and for helping users: recover, suspend, delete, update.

Gemini reviewed this model. This plan sorts Gemini's points into the ones the code already handles and the ones still open. It also covers what Gemini missed, and sets out a build order. I checked everything against `main` at `6a2e705` and against the earlier sessions: the v2 passcode library, usernames + security hardening, analytics, and the usernames plan in `plans/usernames.md`.

---

## 1. Where we really stand (checked in code)

| Area | Built | Missing |
|---|---|---|
| Key login | 16-char passcode, peppered HMAC, 7-day `__Host-` cookie, `session_version` signs out every device, rate limits, step-up passcode for sensitive actions (`src/lib/step-up.server.ts`) | — |
| Recovery key | Username + key resets the passcode, signs out every device, freezes valuable actions for 72h (`src/lib/account-security.ts`) | **Optional.** It's only made if the user opens the Security panel. Nothing issues one at sign-up. |
| Email | Encrypted address, alerts, a 72h email recovery that unlocking cancels (`src/lib/account-email.ts`) | **Off in production.** `mailMode()` in `src/lib/mail.server.ts` needs Resend plus a verified sending domain, so it waits on the domain. |
| Plans | `src/lib/entitlements.ts`: one gate, lapsed choices hidden rather than broken | Always returns FREE. No tiers, no billing data. |
| Usernames plan, phases 1–2 | — | Not built: `/@username` home, `/h/<code>`, account deletion, name holds |
| Admin | — | Nothing yet |
| Landing page, terms, privacy | Planned as a separate website on `identicuz.com` (`plans/landing.md`) | Not built. `/` is still the studio itself. |
| Hosting | Netlify | Moving to Cloudflare first (`plans/infrastructure.md`); billing is built there |
| Passkeys (security phase B) | `security_events` already allows the kinds | Not built |

**So no, losing an account is not solved yet.** Today, someone who loses their passcode and never made a recovery key can't get back in. Email recovery can't help in production. With payments on top, that's exactly Gemini's chargeback trap.

The code comments point to `plans/account-security.md`, but that file isn't in this checkout. It was probably written in another environment. Worth adding to `plans/`.

---

## 2. Gemini's concerns: solved vs still to do

| Gemini's point | For us | What we do |
|---|---|---|
| Lost key ⇒ can't cancel ⇒ chargeback | **Still a problem** (see §1) | §4: billing control that never needs the studio login |
| Billing identity separate from app identity | **Already our design.** Everything keys on the internal library id, never the username. | Store the Stripe customer id against the library id. |
| "Tie the key hash to the Stripe customer id" | **Don't.** Passcodes rotate, and every recovery replaces them. | Tie billing to the library id. |
| Chargeback ratio penalties | **To do** | §5 dispute prevention. Stripe charges a dispute fee (about $15 in the US), more than two months of revenue, so refunding is cheaper than fighting. |
| "Try it" CTA is bait-and-switch | **To do.** The website is planned (`plans/landing.md`). | "Start 7-day trial for $1", with "then $6.99/mo · cancel anytime" (or "then $69.90/yr") right under the button. |
| Spell out feature limits | **Half done.** `entitlements.ts` is the single source. | Define the three plans in `src/lib/plans.ts` (§5.1); entitlements and the pricing copy come from it. |
| Payment first, then key, then studio | **Mostly to do.** The key-reveal screen already exists: copy, download .txt, "I saved it" checkbox (`page-status.tsx`). | Reuse it after checkout, and add the recovery key to it. |
| Payment filters out bots | True, but **it invites card testing.** $1 checkouts attract stolen-card testers. | §5 fraud list |
| 7-day session lock screen | **Mostly done.** 7-day cookie, unlock form that password managers fill. | Polish only: remember the username, say "your session ended" |
| Remember the username | **To do (small).** | localStorage, with "Not you?". Usernames are public anyway. |
| Upgrade without a new key | **The design allows it.** | Stripe subscription update with proration (§5.2) |
| Session expiry = trial end? | **Gemini mixes them up.** | The 7-day *session* and the 7-day *trial* are unrelated. Keep them apart in code and copy. |

---

## 3. Free or paid: my recommendation is "build free, pay to publish"

You're right that a fully free page kills revenue: people would keep one free page forever. But a fully pay-first funnel has to sell everything from a landing page, and the people who drop out are ones who would have paid. That surprise-charge feeling is also what drives disputes.

**Recommended:**
- Anyone can open the studio and build a page, with no account.
- Nothing goes live and no QR downloads until they start the $1 Creator trial or buy Pro or Abundance. "Publish" opens the paywall, which shows all three plans.
- So nobody gets a free live page, and the product sells itself before the card comes out.
- Drafts are only React state today (`src/components/studio/drafts.ts`), so they must be saved locally before the Stripe redirect. Text goes in localStorage, images in IndexedDB, then both are restored on return.

**Existing accounts** on imprint-qr.netlify.app are yours or test accounts. Mark them always-free (comp) through admin.

---

## 4. Lost access, in layers (your "can still cancel" requirement)

1. **The recovery key is required at sign-up.** It's shown with the passcode on the same forced copy / download / "I saved it" screen. Uses the existing `issueRecoveryKey`.
2. **The billing email becomes the recovery email.** Checkout always collects an email. During onboarding, a 6-digit code goes to it (the existing `account_emails` verify flow). That makes it the verified recovery address, unless the user opts out. Recovery still waits 72h and is cancelled by unlocking, which is the existing design.
3. **identicuz.com/billing needs no studio login.** It's a static page on the website (`plans/landing.md`) that links to Stripe's hosted Customer Portal login page: enter the billing email, get a one-time link, then cancel, change card or download invoices. Stripe hosts all of it, so even someone with no key and no recovery can stop the renewal.
4. **Support-assisted recovery by an admin (§7).** The admin never sees or sets a passcode. They start a recovery that emails the verified or billing address, with the same 72h wait and an alert.
5. **If all of that fails,** they cancel through layer 3. The account lapses (§5) and its data is kept for the retention window.

---

## 5. Billing design (Stripe)

### 5.1 Plans and prices

| | Creator | Pro | Abundance |
|---|---|---|---|
| Monthly | $6.99 | $12.99 | $65.99 |
| Yearly (10× monthly) | $69.90 | $129.90 | $659.90 |
| $1 / 7-day trial | ✓ (into monthly or yearly) | — | — |
| Link Hub, contact pages, text QR, all templates and themes, analytics, PNG/SVG, one username | ✓ | ✓ | ✓ |
| MCP server (`plans/mcp.md`; standard pages only on Pro) | — | ✓ | ✓ |
| Username selling (`plans/usernames.md` §3) | — | ✓ | ✓ |
| AI mascot (`plans/ai_mascot(not_started).md`) | — | — | ✓ |
| Custom pages (`plans/mcp.md` §4) | — | — | ✓ |
| Playable ads (last feature to be built; its own plan later) | — | — | ✓ |

- **Stripe:** three Products, six Prices, found by `lookup_key` (`creator_month`, `creator_year`, `pro_month`, `pro_year`, `abundance_month`, `abundance_year`), never by hard-coded ids. The $1 is a separate one-time Price.
- **One source of truth in the studio:** `src/lib/plans.ts` holds tier ids, prices (for display) and features; `entitlements.ts` derives the gates from it. The website keeps its own copy in `content/pricing.ts` (it's a separate repo). Later the studio can serve it as JSON for the website to read at build time.
- **Features that aren't built yet** are listed on the website as "Coming soon". A plan never charges for a feature that isn't live without saying so (`plans/landing.md` D9).

### 5.2 Checkout, changes and cancelling

**Checkout**
- Hosted Stripe Checkout in subscription mode, with the plan and billing period carried from the website (`studio.identicuz.com/start?plan=creator&billing=year`).
- **Creator trial:** the Creator monthly or yearly price with `trial_period_days: 7`, plus the one-time $1 line item. Pro and Abundance start paid at once.
- Must test in Stripe test mode that the $1 is charged at sign-up and the $6.99 (or **$69.90**) on day 7.
- A trial that rolls into **yearly** charges $69.90 on day 7, a much bigger surprise than $6.99. The checkout copy, the confirmation email and the trial-ending reminder (Dispute prevention, below) all state the exact amount and date.
- `client_reference_id` = a pending-signup id.
- Statement descriptor "IDENTICUZ", so people recognise the charge. Unrecognised charges are a top dispute cause.

**Upgrades** (Creator → Pro → Abundance, or monthly → yearly)
- Through the Stripe Customer Portal or the studio, as a subscription update with proration, effective at once.
- **Upgrading during the trial ends the trial** (`trial_end: 'now'`) and charges the new plan, so the $1 trial can't unlock Pro or Abundance features.

**Downgrades** (Abundance → Pro → Creator, or yearly → monthly)
- Scheduled for the **end of the paid period** (a subscription schedule), so nobody loses features they've paid for.
- Features the new plan doesn't include are hidden, never broken, as everywhere in `entitlements.ts`:
  - **MCP:** grants are kept; tools return `PLAN_REQUIRED` (`plans/mcp.md` §6).
  - **Username selling:** open listings and offers are withdrawn.
  - **AI mascot, playable ads:** switched off on public pages; settings are kept.
  - **Custom pages (decided 2026-11-03):** they're public pages, so printed codes may point at them. They follow the lapse rules in §5.3: live for the 14-day grace, three warnings (at the downgrade, 3 days before going offline, and on the day), then offline. Before that, the owner can turn each one into a Link Hub with one click and keep it live on the lower plan.

### 5.3 Data, webhook, access and lapses

**Data (new migration `db/migrations/0017_billing.sql`, numbered per `plans/infrastructure.md` §4.7; 0015/0016 went to usernames, `plans/reserved_usernames.md`)**
- `subscriptions`: library_id PK → libraries, stripe_customer_id unique, stripe_subscription_id, status, **plan** ('creator' | 'pro' | 'abundance'), **billing_interval** ('month' | 'year'), price_id, trial_end, current_period_end, cancel_at_period_end, **scheduled_plan** (a pending downgrade), ended_at, updated_at
- `pending_signups`: id, checkout_session_id, username reserved for 30 min, claimed_at, expires_at. Reserving checks the same rules as `createAccount`: `usernameProblem`, protected names, and `username_key` (`plans/reserved_usernames.md` §5).
- `stripe_events`: event id PK, for idempotency
- `libraries.plan_override`: null | 'creator' | 'pro' | 'abundance'. Comp accounts get a plan for free; yours and test accounts get 'abundance'.
- `libraries.suspended_at`, `libraries.suspended_reason`

**Webhook `/api/stripe/webhook`** (signature-verified, idempotent)
- events: `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid|payment_failed`, `charge.dispute.created`
- **Company names** (`plans/protected-names.md`): the $10,000 fee is a one-off **Stripe Invoice** (card, ACH, wire). `invoice.paid` for a claim marks it paid; a dispute on it withdraws the grant (`revokeClaim`). No plan is needed to claim a company name.
- Stripe is the source of truth; our table is a cache of it.

**Access by state**

| State | Pages | Studio |
|---|---|---|
| trialing, active | live | the plan's features |
| past_due (Stripe retrying the card) | live | full, with a "fix your card" banner |
| canceled / unpaid, days 0–14 (grace) | live | free look, a "resubscribe" banner, emails |
| after grace | **offline**: "temporarily unavailable", never anyone else's page, never cached | can resubscribe; everything comes back at once |
| 90 days after going offline | erased through the usernames-plan deletion flow, then the name goes on its 90-day hold | — |

- Cancelling during the trial keeps access until day 7. The $1 isn't refunded, and the terms say so.
- Printed QR codes break when pages go offline, so warn three times: when they cancel, 3 days before going offline, and on the day.

**Dispute prevention**
- Turn on Stripe's trial-ending reminder email (it fires on `trial_will_end`, about 3 days ahead) and receipts that include the portal link.
- Self-serve cancel in one click, inside the studio and at /billing.
- A clear refund policy. Refund when in doubt.
- Watch `charge.dispute.created`.

**Fraud**
- Hosted Checkout gives Radar and 3DS.
- Rate-limit Checkout creation per IP (existing `enforceLimit`).
- One $1 trial per card: check the card fingerprint on `checkout.session.completed`. A repeat card gets no trial.
- Optionally block prepaid cards.

**Tiers**
- `entitlementsFor` reads `plan_override`, `subscriptions` and `suspended_at`.
- It becomes async. Its 3 callers in `src/lib/creations.functions.ts` already have the library id.
- `CREATOR_ENTITLEMENTS`, `PRO_ENTITLEMENTS` and `ABUNDANCE_ENTITLEMENTS` are built from `src/lib/plans.ts` (§5.1). Flags the later plans add: `aiBuilder` (MCP), `usernameSelling`, `customPages`, `aiAssistant`, `playableAds`. A feature that isn't built yet stays `false` everywhere until it ships.

**Tax and legal (yours)**
- Stripe direct makes you the seller.
- Turn on Stripe Tax and register where your sales require it.
- Publish terms, privacy and refund policy on the website at identicuz.com (`plans/landing.md`). Stripe needs them before you can go live.
- Auto-renewal and trial rules differ by country and US state: clear consent, a confirmation, easy cancel. A trial that rolls into a **yearly** plan needs extra care here. Get a quick legal check before launch.

---

## 6. Onboarding flow

1. **identicuz.com/pricing** → "Start 7-day trial for $1" on Creator, or a Pro / Abundance button, each Monthly or Yearly (or "Publish" in the studio, which shows the same three plans).
2. **Pick a username** first. It's checked with the existing `checkUsername` and reserved for 30 min, so nobody pays and then finds their name taken.
3. **Stripe Checkout** collects the card and email.
4. **studio.identicuz.com/welcome?session_id=…**
   - The server fetches the session from Stripe. It must be paid or trialing, and not yet claimed.
   - It creates the library, the subscription row, passcode and recovery key in one transaction (`withTransaction`).
   - It shows both secrets on the forced-save screen, then the billing-email code (§4.2).
   - The 7-day cookie is set.
5. **If the tab closes after paying,** the webhook keeps the pending signup and a "finish setup" link is emailed. The link is one-time and expires.

---

## 7. Admin and always-free accounts

**Who is an admin**
- A server-only env allowlist: `IMPRINT_ADMIN_IDS`, library ids.
- Not a database column, so a leaked or injected database can't create an admin.
- Admins need a passkey (security phase B) before production use. Until then, every admin action needs the passcode step-up.

**Console:** `studio.identicuz.com/admin`. It's never linked anywhere, `noindex`, and returns 404 to non-admins.

**What admins can do**
- search by username or billing email (lookup through the email HMAC)
- view an account summary: plan, status, pages, security events. Secrets are never shown.
- comp / uncomp
- suspend / unsuspend with a reason (pages offline, login blocked)
- sign out every device
- start an assisted recovery (§4.4)
- schedule deletion through the normal grace flow
- release or rename a username, for trademark or impersonation disputes
- open the customer in the Stripe dashboard for refunds and cancellation

**Accountability**
- `admin_actions`: an append-only audit log. (Company-name reviews already log to their own `org_claim_events`, and `/admin` already exists for them: `plans/protected-names.md`. Extend that page, and keep its rules: `IMPRINT_ADMIN_IDS`, the missing page for everyone else, and a passcode on every action.)
- Every action also writes the user's `security_events` ("Support did X"), so they see it and get an email.
- No "log in as user". At most, a read-only preview.

---

## 8. Domain layout and what buying the domain unblocks

**Hosts** (details in `plans/infrastructure.md` §2 and `plans/landing.md` §3)
- **identicuz.com, website Worker** (separate project): landing, pricing, feature pages, terms, privacy, refund policy, `/billing`
- **identicuz.com, app Worker** (path routes): public pages `/l/<id>`, `/c/<id>`, `/i/<id>`, `/h/<code>`, usernames (`/@username`, `plans/landing.md` D4), `/api/qr`, `/api/vcard/*`, `/api/e`
- **studio.identicuz.com, app Worker:** studio, My creations, `/recover`, `/start`, `/welcome`, `/admin`, `/api/stripe/webhook`

**How it's served**
- On Cloudflare, not Netlify. The app Worker answers both of its hosts and 301s a route that's on the wrong host.
- The cookie stays `__Host-` on the studio host only, so creators' public content never shares an origin with the login.

**Old URLs**
- imprint-qr.netlify.app answers with permanent 301s to the same path on identicuz.com, **forever**, because codes are already printed.
- Set `VITE_PUBLIC_SITE_URL=https://identicuz.com`.

**The domain unblocks**
- Resend domain verification, which turns email on in production
- Stripe go-live, which needs a public site and policies
- HSTS preload
- Rebrand Imprint → Identicuz in UI copy, the manifest, mail sender, `.txt` key files and the statement descriptor. **Server env names keep their `IMPRINT_` prefix** (`IMPRINT_PASSCODE_PEPPER`, `IMPRINT_EMAIL_KEY`, `IMPRINT_ADMIN_IDS`): renaming them gains nothing and risks losing a value that must never change.

---

## 9. Lock-screen polish (small)

- After a successful unlock, store `{username, expiresAt}` in localStorage, wrapped in try/catch.
- The `UnlockForm` in `src/routes/library.tsx` then prefills the username: "Welcome back, @name. Paste your passcode to continue", with a "Not you?" link that clears it.
- If the stored `expiresAt` has passed, add "Your 7-day session ended."

---

## 10. How this fits `plans/usernames.md`

- Phases 1–2 there (home page, `/h/<code>`, deletion, holds) are still unbuilt and still right.
- **Changes billing brings:**
  - Deleting an account cancels its subscription right away, through the Stripe API.
  - An erased lapsed account goes through the same release and 90-day hold.
  - A suspended or offline account's `/@username` and `/h/<code>` show "unavailable".
- That plan's phase 3 (security before payments) is mostly done: recovery key, step-up, email, alerts. Still open: passkeys, and turning email on.

---

## 11. Roadmap

| # | What | Depends on |
|---|---|---|
| 0 | **You:** buy identicuz.com (week of 2026-11-03), open Stripe (test mode first), a Resend account, a legal check of terms and auto-renewal (including trial → yearly) | — |
| 1 | Move to Cloudflare (`plans/infrastructure.md`) + host split + 301s from Netlify + email on in prod + Identicuz rebrand | 0 |
| 2 | Recovery key at sign-up, lock-screen polish, admin foundation (comp, suspend, `admin_actions` audit log). The allowlist, `/admin` and passcode-per-action already exist from company names. | — (can start now) |
| 3 | Billing core: `plans.ts`, migration, webhook, checkout for all three plans and both periods + username reservation, `/start`, `/welcome`, async entitlements, upgrades and scheduled downgrades, in-studio portal link | 1 (built on Cloudflare; Stripe test mode is enough) |
| 4 | Pay-to-publish paywall with drafts that survive the Stripe redirect | 3 |
| 5 | Lapse handling: grace, offline, warnings, scheduled job, card-fingerprint trial limit | 3 |
| 6 | Website pricing switches from "Join early access" to real checkout links; `/billing` page; email the waitlist (`plans/landing.md` §5, §8.4) | 3 |
| 7 | Usernames phases 1–2, plus deletion that cancels billing | 3 |
| 8 | Passkeys (required for admins) | — |
| 9 | Plan features as they're built: MCP (Pro), username selling (Pro, Abundance), custom pages and AI mascot (Abundance), playable ads last (Abundance) | their own plans |

**Critical files**
- `src/lib/entitlements.ts`
- `src/lib/account.functions.ts`
- `src/lib/creations.functions.ts`
- `src/lib/account-security.ts`
- `src/lib/mail.server.ts`
- `src/routes/library.tsx`
- `src/components/studio/page-status.tsx`
- `src/components/studio/claim-username.tsx`
- new: `src/lib/plans.ts`, `src/lib/billing*.ts`, `src/routes/api/stripe.webhook.ts`, `src/routes/start.tsx`, `src/routes/welcome.tsx`, `src/routes/admin.tsx`, `db/migrations/0017_billing.sql`, `0018_admin.sql` (`/billing` lives on the website). `src/routes/admin.tsx` and `src/lib/admin.server.ts` already exist (company names): extend them.

**Reuse**
- `enforceLimit` / `DB_LIMITS`
- `assertSameOrigin`
- `withTransaction` (`src/lib/db.ts`)
- `requireStepUp`
- `issueRecoveryKey`, `resetAfterRecovery`
- `logSecurityEvent`
- the account_emails verify flow
- `sendMail`
- the `RecoveryKeyCallout` and passcode-reveal UI

---

## Verification (each phase)

- `npm run typecheck`, `npm test` (add the new test files to the list), `npm run lint`, `npm run check:auth`.
- **Billing in Stripe test mode:** `stripe listen --forward-to localhost/api/stripe/webhook`, test clocks to move through day 7, then the lapse states.
  - Check the $1 then $6.99 charges, and $1 then $69.90 for a trial into yearly.
  - Check that Pro and Abundance start paid, with no trial.
  - Check that upgrading during the trial ends it and charges the new plan.
  - Check that a downgrade waits for the period end, then hides the higher plan's features without breaking pages.
  - Check that a webhook replayed twice changes nothing.
  - Check that a forged signature is rejected.
  - Check that a second trial on the same card is refused.
- **Lost key end to end:**
  - Cancel through `/billing` with only the email.
  - Recover through the recovery key.
  - Recover through email: 72h wait, cancelled by unlocking.
  - Admin-assisted recovery: the user is alerted and it appears in the audit log.
- **Lapse:** pages stay live during grace, go offline after it with the "unavailable" page and no caching, and come back on resubscribe.
- **Admin:** a non-admin gets 404. Every action needs step-up and shows in both logs.
- **Hosts:** studio routes on the apex 301 to studio, website pages come from the website Worker, and old netlify.app QR paths 301 to identicuz.com.
- Before/after screenshots on mobile and desktop (Edge via Playwright, as in memory), then the production smoke checks.
