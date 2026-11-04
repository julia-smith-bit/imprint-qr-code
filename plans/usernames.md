# Username home pages: `identicuz.com/@cozimo`, designed for transfers, deletion and paid names

## Context

Public pages live at `/l/<16-char id>` (Link Hub) and `/c/<16-char id>` (contact page). You want three things:

- **Now:** `/@<username>` shows the owner's **Home page**, which must be a Link Hub.
- **Next:** users can **delete their account**. That erases all their data and releases their username.
- **Later:** **usernames get a price.** Users can sell a name to each other, and a released name can only be claimed again by paying (a fixed price or an auction, not decided yet).

The domain is **identicuz.com** (bought the week of 2026-11-03), and this plan is built **after the move to Cloudflare** (`plans/infrastructure.md`). **Selling names is part of the Pro and Abundance plans only** (`plans/payments.md` §5.1). Every plan can claim a username.

**Decided (2026-11-03): usernames live at `identicuz.com/@name`**, not `identicuz.com/name` (`plans/landing.md` D4). The marketing website shares `identicuz.com` and needs its top-level paths for SEO pages. With `/@name`:
- no username can ever block a website page, and no website page can ever take a name from a user
- the app claims one route (`identicuz.com/@*`, `plans/infrastructure.md` §2), so username pages never pass through the website Worker
- a user's page can't pose as an official one (`/@support` is clearly a person; `/support` wouldn't be)
- QR codes are unaffected: they use the permanent `/h/<code>` link (§1) This plan analyses the risks of all of this together, then sets out a safe design. The goal is that what we build now never has to be undone when the paid features arrive.

---

## 1. The core problem: a username that can change hands is a hijack risk

Once a username can be transferred, sold or released, `/@cozimo` stops being permanent. Everything that points to it then points to whoever owns it next. That includes printed QR codes, Instagram bios, saved bookmarks and links in old emails.

- **The previous owner's audience gets hijacked.** A café prints `/@cozimo` on 500 menus and later sells the name. Every customer who scans now lands on a stranger's page. That page could be phishing, a scam shop or a competitor.
- **Old traffic is exactly why names will sell.** A buyer pays for `/@cozimo` largely *because* traffic still arrives there. So the money feature works directly against the previous owner's audience.

Instagram, X and TikTok ban username trading in their terms for this reason, plus account-theft fraud. Telegram does auction usernames (on its Fragment marketplace). So it can be done, but only with protections built in from the start.

### The fix: two addresses per account

| Address | Example | Who it's for | Can change owner? |
|---|---|---|---|
| **Username link** | `/@cozimo` | People: typed, spoken, shown in bios | Yes (transfer, sale, release) |
| **Permanent code link** | `/h/k7m2x9pd` | **QR codes** | **Never.** Tied to the account forever and never reused, even after deletion. |

- **QR codes from the studio encode the permanent code link by default.** It opens the account's *current* Home page, so you still get "one code for life": switch your Home page and every printed code follows.
- **The username is the human-readable label** printed next to the code.
- **A username sale or release can't redirect anyone's printed codes.** This closes the biggest physical-world risk.
- **QR size barely changes.** `/h/k7m2x9pd` is about as long as `/@cozimo`, so the codes stay as small and easy to scan.
- **When an account is deleted,** its code link shows "This page no longer exists" forever. It never goes to anyone else.

### Rules for `/@username` itself (digital links can't be protected the same way)

1. **Waiting period after release.** When an account is deleted, its username is **held for 90 days**. During that time `/@cozimo` shows "This page is no longer available", and nobody can take the name, even by paying. That gives the old audience time to notice and stops anyone grabbing the traffic immediately.
2. **New-owner notice.** For 30 days after any change of owner, the Home page shows a small banner: "@cozimo has a new owner since 12 Mar". It's a cheap, honest trust signal against impersonation.
3. **Ownership history.** Every assign, transfer, release and claim is recorded in an append-only log. It's needed for disputes, refunds, chargebacks, legal requests and the banner above.
4. **Nothing internal ever depends on the username.** This is already true: pages, images, analytics and (planned) payments all point to the internal account id. Keep it that way, so a transfer is a one-row change.

---

## 2. Account deletion ("delete everything about me")

**What gets erased.** The schema already cascades most of it. Deleting the account row removes:
- all pages (`creations`)
- all logos and covers (`images`)
- all analytics (`page_events`, through the pages)

Extra work:
- delete `rate_limits` rows keyed to the account id.
- remove the account id from the ownership history, keeping only "this name was released on this date", which no longer identifies anyone.
- sessions die by themselves, because the account no longer exists. To verify: `getSession` returns null for a missing account.

**The deletion flow:**
1. The owner confirms twice: they **re-enter the passcode** and **type their username**.
2. Pages go offline **immediately**, showing the "no longer available" page.
3. There's a **7-day grace period**, during which unlocking with the passcode cancels the deletion. This protects against mistakes, and against someone with a stolen passcode deleting a valuable account.
4. After 7 days, a **scheduled job** (a Cloudflare Cron Trigger, `plans/infrastructure.md` §4.8) erases everything for good. The username then enters the 90-day hold.

**What we have to be honest about** (in the privacy policy):
- **Backups.** Neon (in our own account, `plans/infrastructure.md`) keeps point-in-time restore history for a limited window, plus our nightly backups. Deleted data disappears from backups only when that window runs out, so say "fully erased within N days".
- **Payment records.** Once money is involved, tax law usually requires keeping invoices for years. Those stay with the payment provider (Stripe), keyed to a payment id, not to the Identicuz account.
- **Data protection law.** If you serve EU users, GDPR expects erasure "without undue delay". A 7-day grace period plus a backup window is a normal, defensible setup.

**Paid names and deletion:** deleting an account releases a username, *even a purchased one*, with no refund. This goes in the terms.

---

## 3. Money: selling released names and transfers between users

**Recommended order, from simplest to riskiest:**

1. **Identicuz sells released names (no payouts).**
   - When the 90-day hold ends, a name becomes claimable for a **fixed one-time price**, with Stripe Checkout as the hosted payment page.
   - Identicuz is the only seller, so this avoids the hardest marketplace problems: paying sellers, seller identity checks, and fake bids by a seller.
   - My recommendation is a fixed price, perhaps tiered by length. Keep auctions for later, and only for names several people want.
2. **Users sell names to each other (a real marketplace).** Listing a name for sale needs **Pro or Abundance**. A downgrade to Creator withdraws open listings and offers (`plans/payments.md` §5.2).
   - Uses **Stripe Connect** with escrow. Stripe handles seller identity checks, payouts and tax forms.
   - Needs everything in section 4 first.

**Risks to plan for before taking money:**

| Risk | What happens | Mitigation |
|---|---|---|
| **Account theft becomes profitable** | Names are worth money, so attackers phish or steal passcodes, then sell or transfer the name | Section 4: second factor, delays, alerts |
| **Stolen cards / chargebacks** | A buyer pays with a stolen card, gets the name, the bank reverses the payment, and the seller was already paid | Complete the transfer only after payment settles. Hold seller payouts 14+ days. A chargeback returns the name to its previous owner. |
| **Fake bids** (auctions) | The seller bids on their own name with a second account to push the price up | Prefer fixed prices or offers between users. Auctions only for names Identicuz itself sells. |
| **Money laundering** | Two accounts controlled by one person move money through fake "sales" | Price caps, Stripe Connect identity checks, a platform fee, and watching for unusual patterns |
| **Trademarks and impersonation** | Someone buys or sells `nike` or `mcdonalds` and Identicuz profits from it, which is legal exposure | Terms: names that infringe a trademark or impersonate someone can be taken back without compensation. A protected-names list that can't be sold. A dispute and report process. |
| **Regulation** | Running a marketplace that pays sellers brings reporting and tax duties (for example EU DAC7, VAT on digital sales), depending on where you operate | Get a legal check before launching user-to-user sales. Stripe covers much of the tax handling. |

---

## 4. Security: protecting accounts and data

**Already solid** (checked in the code):
- **Connections:** HTTPS with HSTS (`includeSubDomains`).
- **Session cookie:** `__Host-`, HttpOnly, Secure, SameSite=Lax.
- **Sessions:** signed tokens, plus `session_version` to sign out every device.
- **Requests that change data:** same-origin checks.
- **Passcodes:**
  - 80 random bits, stored as SHA-256.
  - Sign-in attempts limited to 10 a minute and 50 a day.
  - Never put in URLs.
- **Page headers:** CSP `frame-ancestors 'none'`, `nosniff`, a strict referrer policy.
- **Links on pages:** only `http(s)` (no `javascript:`).
- **Images:** checked again whenever served, and served sandboxed.
- **Analytics:** no IPs, no cookies, and visitor hashes that rotate daily.

**The weak point once names have value: the passcode is the only key.**
- Whoever has it fully owns the account, and a lost passcode can't be recovered.
- That's fine for a free tool. It isn't enough once a username can be sold.

**Before any money feature ships:**
1. **A second factor for valuable actions.** Optional at first, then required for anyone holding or selling a paid name. Options are a **passkey** (WebAuthn: phishing-proof, my recommendation) and/or a **verified email**. `better-auth` is already a dependency and has passkey and 2FA plugins.
2. **Step-up confirmation** (passcode plus the second factor) for: transferring or selling a username, deleting the account, replacing the passcode, and changing payout details.
3. **Cooling-off delays with a cancel button.** Transfers wait 72 hours; deletion waits 7 days. Sessions are already limited to 7 days.
4. **Security alerts** by email or in the app: "Your username transfer started", "Your account is scheduled for deletion".
5. **Recovery.** A verified email or passkey gives a way back if the passcode is lost. Without it, a lost passcode means a lost (paid-for) name.

**Specific to the `/@username` route:**
- **No open redirects.** The `/@Cozimo` → `/@cozimo` redirect is built only from the checked name, never by echoing what was typed.
- **No database hit for junk.** The name's format is checked before querying, and the query takes the name as a parameter, not pasted-in SQL text.
- **No caching of username and code pages.** Otherwise, after a transfer or deletion, the CDN could keep serving the *old owner's page*. That would be a data leak and would break "delete everything". If caching is added later, use cache tags and purge on every change.
- **Look-alike names** (`cozimo` vs `coz1mo`). ASCII-only already blocks letters from other alphabets. The rest is handled by the new-owner banner plus reporting.
- **Home pages are opt-in, Link Hubs only.** Contact pages, which hold phone numbers and emails, stay on unguessable links forever.

---

## 5. The new domain (affects what we build now)

- **The new domain is `identicuz.com`.** Every QR code already printed encodes `imprint-qr.netlify.app/...`.
  - When you move, keep that site running and sending **permanent (301) redirects to the new domain, forever**.
  - Deleting the Netlify site or letting it lapse would break every printed code.
- **Ideally, buy the domain before promoting username links and permanent codes.**
  - QR codes take their domain from `VITE_PUBLIC_SITE_URL`, so once that's set, new codes use the new domain.
  - That way the first wave of printed "codes for life" already carries the final domain.
- **Turn on HSTS preload** for the new domain once it's stable.

---

## 6. Roadmap

| Phase | What | Status |
|---|---|---|
| **1** | Home page (`/@username`), permanent code link (`/h/<code>`) used by QR codes, more reserved names, ownership-history and name-hold tables | After the Cloudflare move |
| **2** | Account deletion: two confirmations, 7-day grace period, scheduled erase, 90-day name hold | After the Cloudflare move (tables from phase 1) |
| 3 | Security upgrade: passkey/email, step-up confirmation, alerts, recovery | Before any payments |
| 4 | Identicuz sells released names, fixed price via Stripe Checkout | Later, after billing |
| 5 | Transfers between users with Stripe Connect escrow (and auctions, if wanted); selling needs Pro or Abundance | Later, after a legal check |

**Protected company names** (`plans/protected-names.md`) are never sold, listed, auctioned or transferred between users. A company gets its own name through the claim review, and only an admin moves a granted name. Names Identicuz sells after a hold must pass `protectedMatch` too.

---

## 7. Implementation plan: phases 1–2

### Database migration: `db/migrations/00NN_home_pages.sql`
- Take the next free number when the work starts. `0007` is already used (`0007_page_theme.sql`), and `0013`/`0014` are booked for billing and admin (`plans/infrastructure.md` §4.7).
- `libraries.home_creation_id text references creations(id) on delete set null`. The server code allows only Link Hubs owned by the same account.
- `libraries.deleting_at timestamptz`: when set, the account is pending deletion; its pages and links are offline, and the passcode can cancel.
- `home_codes (code text primary key, library_id text unique references libraries(id) on delete set null, created_at)`:
  - one 8-character code per account, created with the account or on first use.
  - **The row survives deletion** (library_id becomes null), so a code is never handed out again.
- `username_events` **already exists** (`0015_username_format.sql`, with `renamed` for company-name grants, `plans/protected-names.md`). It's append-only; library_id is removed when the account is erased.
- `username_holds (username text primary key, reason text, available_at timestamptz)`. Key it by `username_key` (separators dropped), so a held `john-doe` also blocks `john_doe`.
  - Creating an account or claiming a name must reject names on hold.
  - Later this table will also hold sale state (price, auction).

### Username rules: `src/lib/username.ts`
- Add more reserved names: pricing, about, terms, privacy, legal, blog, docs, explore, new, create, edit, dashboard, stats, analytics, qr, links, pages, home, download, features, faq, status, assets, auth, oauth, callback, verify, reset, welcome, www, mail, embed, share, market, marketplace, auction, transfer, buy, sell, identicuz, lyynki, start, demo, guides, vs, for, mcp, refund, careers.
- **The marketing website's page slugs** (`plans/landing.md` §4: link-in-bio, digital-business-card, qr-code-generator, qr-code-analytics, playable-ads, ai-mascot, custom-pages, usernames, …) can't collide with `/@name` addresses. Reserve the main ones anyway, so nobody can be `@pricing` or `@playable-ads` and look official.
- Done (2026-11-03): `identicuz` and `lyynki` are reserved and are prefixes too. Usernames allow hyphens, run to 30 characters, and are unique by `username_key` (separators dropped).
- Done: company and brand names are protected, and companies claim them through a review (`plans/protected-names.md`). The `/@name` route must accept the stored shape (`isStoredUsernameShape`: 2–30 characters, may start with a digit).
- Before deploying, run a read-only check against production for existing usernames on the new list.
- In `src/lib/account.functions.ts`, `createAccount` and `claimUsername` also check `username_holds`, and record a `username_events` row.

### Server functions: `src/lib/creations.functions.ts`
Reuse `toPublic`, `session()`, `assertSameOrigin` and `enforceLimit`, following the `deleteCreation` pattern.
- `getHomeByUsername` and `getHomeByCode`: one indexed query each, skipping pending-deletion accounts. Returns the page, the username and the new-owner banner date.
- `setHomePage({ id | null })`: needs a session; only the owner's own Link Hub.
- `getLibrary`: add `homeId`, `homeCode` and `deletingAt` to the result.
- `getPublicCreation`: return null while the account is pending deletion.

### Account functions: `src/lib/account.functions.ts`
- `requestAccountDeletion({ passcode, username })`: same-origin check, rate limit, and both values must match. Sets `deleting_at` and signs out every device.
- `cancelAccountDeletion`: unlocking an account that is pending deletion offers to cancel.

### Scheduled erase: a Cron Trigger job (`src/lib/jobs/`, `plans/infrastructure.md` §4.8)
Runs daily:
- For accounts past the 7-day grace period:
  - add the username hold (90 days)
  - write the `released` event
  - delete the `rate_limits` rows
  - remove the account id from the ownership history
  - delete the `libraries` row (everything else goes with it).
- Clears expired holds.

### Routes
- `src/routes/@{$username}.tsx` (TanStack Router's prefix-parameter syntax for `/@name`) and `src/routes/h/$code.tsx`.
- Move `LinksPage`/`LinkList` out of `src/routes/l/$id.tsx` into `src/components/link-hub-page.tsx` so all three routes share them.
- The username route normalizes the name and redirects to the canonical form: `/@Cozimo` → `/@cozimo`. Since 2026-11-03, look up by `username_key` and redirect to the stored spelling: `/@John_Doe` and `/@johndoe` → `/@john-doe` (`plans/reserved_usernames.md` §5). Bare `/cozimo` belongs to the website and is never redirected to a username (that would bring the collisions back); the website's 404 page simply says "Looking for a profile? Profiles live at identicuz.com/@name".
- Missing pages use `notFound()` for a real 404, with a friendly page: "not set up yet" or "no longer available".
- Responses are not cached.
- Tracking uses the resolved page id.

### UI (existing tokens, pills and buttons)
- **`src/components/studio/page-status.tsx`:** "Make this my Home page", the short link, and the code link.
- **`src/components/qr-generator.tsx`:** for the Home page, the QR encodes `qrUrl(origin + /h/code)`.
- **`src/routes/library.tsx`:**
  - a "Home" pill and a set-home action
  - a warning in the delete dialog when deleting the Home page
  - a **Delete account** section (typed username plus passcode), and a "pending deletion, cancel" state.

### Tests
- Username: reserved and held names.
- Code link: shape and creation.
- `qrUrl` with code links.
- Deletion: the erase job's queries.
- Add to the `npm test` list in `package.json`.

## 8. Verification
- Run `npm run typecheck`, `npm test`, `npm run lint` and `npm run check:auth`.
- `npm run dev`, then go through:
  - **Home page:** set a Home page, then:
    - `/@username` and `/h/<code>` both show it.
    - switch the Home page, and both follow.
    - a contact page is rejected as Home.
  - **Redirects and old routes:**
    - `/@Username` redirects to `/@username`.
    - bare `/username` is not handled by the app (on production it's the website's).
    - `/nobody_here` returns 404.
    - `/library`, `/l/<id>`, `/c/<id>`, `/api/qr` and `/favicon.svg` are unchanged.
  - **Deletion:**
    - request deletion: pages go offline, all devices are signed out, and unlocking can cancel.
    - run the erase job with time moved forward: every row of that account is gone.
    - `/h/<code>` shows "no longer exists" and the code is never reused.
    - the username is held: creating an account with it is rejected until the hold ends.
  - **Analytics:** a scanned QR counts as a QR visit on the right page.
- Take before/after screenshots of the studio and My creations on mobile and desktop.
- Deploy, then repeat the smoke checks on production.
