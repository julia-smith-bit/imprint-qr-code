# Identicuz playable ads: mini-game ads on a creator's page, built into the studio

## Status

**Not started. Plan only (2026-11-06).** No code in this repo (`qr`) changes for it yet.

Playable ads are an **Abundance** feature ($65.99/mo, `plans/payments.md` §5.1) and **the last feature on the roadmap** (`plans/infrastructure.md` §11, "Order against the other plans"). This is the plan `plans/landing.md` §11 said would come later.

**What exists today**
- **In this repo:** nothing. Playable ads are only mentioned in `landing.md`, `payments.md`, `ai_mascot(not_started).md` and `infrastructure.md`.
- **In the website repo** (`inspo/LT_IMP`, branch `playable-ads-demo`): a live demo is being built on `/playable-ads`. It has a mini ad studio, six games, a public page with a featured Play tile, and a scripted AI assistant. The games live in `LT_IMP/src/games/`. **They become this feature's first templates** (§6), as `landing.md` §4.1 planned.

**What this plan builds on** (nothing here starts before these are done)
- the Cloudflare cutover (`plans/infrastructure.md` phase 4)
- billing and async entitlements (`plans/payments.md` phase 3)
- MCP phases A–C: drafts, versions, the block registry (`plans/mcp.md` §4–§5)
- AI mascot phase M4: mini-games, campaigns and server-decided rewards (`plans/ai_mascot(not_started).md` §9). Playable ads reuse that runtime instead of building a second one.

---

## 1. What a creator gets

1. **Make an ad** in the studio: pick one of six games, brand it, write the copy, set the goal.
2. **Put it on a Link Hub.** It shows as a **Play tile**, the bento hero tile, with a cover, a title and a Play button.
3. **A visitor taps Play.** The game opens full screen: start screen → game with a HUD → end card.
4. **The end card's button** sends them where the brand wants:
   - **App install:** one smart link. iPhone opens the App Store, Android opens Google Play, anything else gets a page with both.
   - **Website or checkout:** the brand's URL.
   - Optionally with a **reward** (a discount code) earned by finishing the game. The server decides the reward, never the game.
5. **Print the page's QR.** A QR can open the game straight away (`/l/<id>?play=1`).
6. **Measure it:** tile views, plays, finishes, button taps, rewards claimed, QR vs link.

**Who it's for:** app makers (installs), shops and consumer brands (checkout with a reward), cafés and events (a promo on a printed QR), creators with sponsors (a sponsor's game on their page).

---

## 2. Decisions

| # | Decision | Why |
|---|---|---|
| P1 | **A new creation kind, `"ad"`** (`CreationKind = "links" \| "contact" \| "ad"`) | It gets an id, `revision`, images, My creations, drafts and versions (MCP §5) for free. One ad can be placed on several pages. |
| P2 | **An ad is shown through a Play block on a Link Hub**, not as a page of its own | The page and its QR stay the thing people print. A lapsed plan hides one block, not a whole page. |
| P3 | **The Play block is always the hero tile** in bento, and a large cover card in the list and cover layouts | It's the thing the brand pays for. One Play block per page. |
| P4 | **The QR targets the page with `?play=1`**, never the ad | A printed code keeps working whatever happens to the ad: paused, replaced or downgraded, the page still opens. |
| P5 | **Games are our code only**, six templates at launch | No creator code runs on identicuz.com. Custom games come later through the sandboxed-widget domain (MCP phase E). |
| P6 | **The games are lifted from the website repo**, then this repo becomes their source | The demo work isn't thrown away (`landing.md` §4.1), and the demo and the product play the same games. |
| P7 | **One game runtime and one reward service** for playable ads and the AI mascot's mini-games | `ai_mascot(not_started).md` §10 asks for it. One place to get fairness, caps and abuse right. |
| P8 | **"Everyone who finishes wins"** for every game at launch, chance games included | Skill games can be automated anyway, and a discount for everyone is a discount offer, not a lottery, in most places (§9). |
| P9 | **The smart app link is a server redirect**, `/a/<id>/go` | It works without JavaScript, counts the tap on the server, and can only go to the ad's own stored URLs, so it's never an open redirect. |
| P10 | **No cookies for visitors**, as on every public page | Reward caps use an IP hash plus a claim id kept in `localStorage` only after the visitor taps Start on a reward game (§9.4). |

---

## 3. Where it lives

### 3.1 On a Link Hub: the Play block

- **Stored item** (`src/lib/creations.ts`, next to link, header and text):
  `{ type: "play"; id: string; adId: string }`
- **Rendered block** (`src/lib/link-hub.ts`, `PageBlock`):
  `{ kind: "play"; id; adId; title; subtitle; coverSrc; crop?; ratio?; game }`.
  The tile fields come from the ad's `tile` (§4) when the page loads, not from the page.
- **Rules** (checked by `sanitizeLinksPage` in save mode):
  - at most **one** Play block per page
  - the ad must belong to the same library and be kind `"ad"`
  - an ad that's missing, unpublished or not allowed by the plan is **left out** when the page is shown. The page around it never breaks.
- **Bento:** the Play block takes the hero slot (`BentoKind "hero"`, `src/lib/bento.ts`). A featured link on the same page drops to a `wide` tile. So `maxFeatured` stays 1 and no page ever has two heroes.
- **List and cover layouts:** a full-width cover card with a round Play button.
- **Block registry:** the Play block ships with all four parts at once (validator, renderer, studio editor, MCP schema), as `mcp.md` §4 requires. It's allowed on Link Hubs, on custom pages, and on the `/@username` home page (which is a Link Hub).

### 3.2 Opening the game

- **Tap the tile:** the game opens in a full-screen dialog over the page. The URL gains `?play=1` (history `push`), so the back button closes the game and the page is still there.
- **Deep link `/l/<id>?play=1`:** the page renders as usual, then opens the game at once. `?s=q&play=1` is what the page's QR encodes when "Open the game straight away" is on (§7, Page tab).
- **When the ad can't play** (paused, ended, plan lapsed): `?play=1` is ignored and the page shows normally.
- **The page's data request stays at one query** for the page plus one for the ads placed on it. `infrastructure.md` §8.5 (at most 3 per load) still holds.

### 3.3 The ad's own URLs (app Worker paths on `identicuz.com`)

| URL | What it does |
|---|---|
| `/a/<id>` | A small `noindex` page: the tile, a Play button, and the store badges or website button. It's the fallback for the smart link, and a link a brand can share outside its page. |
| `/a/<id>/go` | The smart link (§8). A 302 to the right store or the website. `Cache-Control: no-store`. |
| `/api/play/start`, `/api/play/finish` | The reward service (§9). |

`creationPath("ad", id)` returns `/a/<id>`. `infrastructure.md` §2's route table gains `/a/*` and `/api/play/*` for the app Worker.

---

## 4. Data model: `PlayableAd` v1

```ts
type GameId = "twenty-one" | "match3" | "catch" | "spin" | "quiz" | "find";

type PlayableAd = {
  v: 1;
  game: GameId;
  brand: {
    name: string;
    logoImageId: string | null;
    colors: { primary: string; accent: string; surface: string }; // #rrggbb
    font: FontPairId;                    // one of the theme's 7 font pairs (src/lib/theme.ts)
    products: { id: string; name: string; imageId: string | null }[]; // ≤ 3
  };
  copy: { headline: string; howTo: string; endTitle: string; endText: string };
  goal:
    | { type: "app"; appStore: string | null; playStore: string | null; cta: string }
    | { type: "website" | "checkout"; url: string; cta: string };
  reward: { on: boolean; text: string; terms: string; mode: "single" | "pool" };
  settings: GameSettings[GameId];        // per game, §6.3
  tile: { title: string; subtitle: string; coverImageId: string | null; crop?: ImageCrop; ratio?: number };
  utm: boolean;                          // add utm_* to website/checkout links (default on)
};
```

- **`reward.code` is write-only.** The single code (or the code pool) is stored server-side in the reward tables (§5), never in `creations.data`. The public read path (`getPublicCreation` / `toPublic`) can't return it, because it isn't there. The studio shows "Code set · `…25`".
- **`reward.terms`** is added to the model the demo uses. Promotion law needs the conditions shown before play (§9.5).

### 4.1 Limits (checked in `sanitizeAd`, the same pure style as `sanitizeLinksPage`)

| Field | Limit |
|---|---|
| `brand.name` | 1–40 graphemes (`clipGraphemes`) |
| `brand.colors.*` | valid hex only. Text on `primary` and `surface` is chosen black or white for 4.5:1, and `accent` is darkened to 3:1 against `surface` if needed, through the theme's contrast helpers. The save returns a warning when it adjusts a colour. |
| `brand.products` | ≤ 3. Name ≤ 32. Image as `LOGO_UPLOAD` (512px) |
| `brand.logoImageId` | `LOGO_UPLOAD` |
| `copy.headline` | ≤ 60 |
| `copy.howTo` | ≤ 120 |
| `copy.endTitle` | ≤ 40 |
| `copy.endText` | ≤ 160 |
| `goal.cta` | 2–24 |
| `goal.appStore` | `https://apps.apple.com/…/app/…/id<digits>` only |
| `goal.playStore` | `https://play.google.com/store/apps/details?id=<package>` only |
| `goal` (app) | at least one store link |
| `goal.url` | `normalizeLinkUrl`, `https` only, plus the Web Risk check (`infrastructure.md` §7.3) |
| `reward.text` | ≤ 80 ("10% off your first order") |
| `reward.terms` | ≤ 240, required when `reward.on` |
| single code | 3–32 characters, `A–Z 0–9 - _` |
| pool | ≤ 10,000 codes per upload (CSV or paste), same character rule, duplicates dropped |
| `tile.title` | ≤ 48 (`TITLE_MAX`) |
| `tile.subtitle` | ≤ 80 |
| `tile.coverImageId` | `COVER_UPLOAD` |

### 4.2 Versioning

- `serializeAd` writes `{ v: 1, … }` into `creations.data` (text, like Link Hubs). `parseAd` reads it and fills defaults for anything missing, so an older ad never breaks.
- **Game settings never rename or remove a field.** Each game's `sanitizeSettings` fills defaults for new fields. A change a stored ad can't survive becomes a **new game id** (e.g. `"match3-2"`); the old one stays playable.
- A `v: 2` shape is read by `parseAd` beside v1 and upgraded on the next save, the same expand → migrate → contract rule as `infrastructure.md` §5.2.
- Drafts and versions come from MCP §5 (`creation_drafts`, `creation_versions`), so an ad can be rolled back like a page.

---

## 5. Storage

New migration: take the next free number at build time (`infrastructure.md` §4.7). **Note:** `0017` is already used in code (`0017_bento_layout.sql`), so the `0017_billing` / `0018_admin` names in `payments.md` need renumbering too.

**`creations`**
- `kind` CHECK gains `'ad'`. The ad's document is `data`, its revision is `revision`, its logo, products and cover go in `images` with `creation_id` = the ad's id, and the image cleanup after a save works as today.

**`ads`** (server-only state, one row per ad)

| Column | Notes |
|---|---|
| `creation_id` text PK → creations, on delete cascade | |
| `game` text | copy of `data.game`, for queries and stats |
| `status` text | `'draft' \| 'live' \| 'paused'` |
| `paused_reason` text | `'owner' \| 'plan' \| 'moderation' \| 'cap'` |
| `starts_at`, `ends_at` timestamptz | optional campaign window |
| `reward_pool_id` text → reward_pools | null when rewards are off |
| `updated_at` | |

**Reward tables, shared with the AI mascot** (P7). `ai_mascot(not_started).md` §11 planned `campaigns`, `campaign_codes` and `campaign_claims`. Build them once, under neutral names, whichever feature ships first (the mascot, by the roadmap):

- `reward_pools`: `id`, `library_id`, `owner_kind` (`'ad' | 'campaign'`), `owner_id`, `mode` (`'single' | 'pool'`), `single_code` (null in pool mode), `per_visitor_max` (default 1), `daily_max`, `total_max`, `code_ttl_days`, `created_at`
- `reward_codes`: `id`, `pool_id`, `code`, `claimed_at`, `play_id`. Unique on `(pool_id, code)`. Partial index on unclaimed codes.
- `reward_claims`: `id`, `pool_id`, `play_id`, `visitor` (IP hash), `claim_id_hash` (from `localStorage`), `code_id`, `at`. Kept for the campaign plus 90 days, then removed by the daily cron.

**`ad_plays`** (one row per signed ticket, reward games only)
- `id` (the play id), `ad_id`, `page_id`, `visitor`, `source` (`'qr' | 'link'`), `started_at`, `finished_at`, `duration_ms`, `outcome` (`'win' | 'none'`), `code_id`
- Kept 90 days.

**`ad_events`** (the funnel, every ad, §10)
- `id` bigserial, `ad_id` → creations, `page_id` → creations (null on `/a/<id>`), `type` CHECK in `('impression','open','start','finish','cta')`, `source` (`'qr' | 'link'`), `deep` boolean (opened by `?play=1`), `store` (`'ios' | 'android' | 'web'`, `cta` only), `duration_ms`, `visitor`, `country`, `device`, `os`, `browser`, `created_at`
- Index on `(ad_id, created_at)`. Same retention and rollup job as `page_events`.
- It's a separate table, not more `page_events` types, because the shape differs and both move to Analytics Engine later (`infrastructure.md` §3).

**`security_events`** CHECK gains `ad_published`, `ad_paused` (and `ai_published` already covers an AI publish).

**Never stored:** visitor emails (v1 shows the code on screen only), raw IPs, anything typed in a game.

---

## 6. The game templates

### 6.1 Where they come from

The website builds them first, in `LT_IMP/src/games/`, for the `/playable-ads` demo:
- a **`GameHost`** shell: start screen → HUD → end card, the same for every game
- a **registry** of the six games
- a `requestAnimationFrame` loop helper, paused when the tab is hidden
- reduced-motion handling

### 6.2 The game contract (what makes them liftable)

```ts
type GameProps<S> = {
  settings: S;
  brand: GameBrand;          // name, logo src, colours, font, product images
  rng: () => number;         // seeded; no Math.random inside games
  reducedMotion: boolean;
  relaxed: boolean;          // no timer, bigger targets (§12)
  outcome: "win" | null;     // from the reward service; spin lands on it, 21 ends on it
  onEvent: (e: GameEvent) => void;
};
type GameEvent =
  | { type: "start" }
  | { type: "score"; value: number }
  | { type: "finish"; score: number; durationMs: number }
  | { type: "quit" };
type GameDef<S> = {
  id: GameId;
  name: string;
  chance: boolean;           // spin, twenty-one
  defaults: S;
  sanitizeSettings: (raw: unknown) => S;  // pure, tiny; the server imports it
  minFinishMs: (s: S) => number;          // the server's timing check (§9.2)
  load: () => Promise<{ default: React.ComponentType<GameProps<S>> }>;
};
```

**Rules a game must follow**
- Imports only React and its own folder. No site code, no studio code, no network calls, no storage.
- Colours and font come in as CSS variables from `brand`. Games never hard-code a colour.
- `settings.ts` (defaults, sanitizer, `minFinishMs`) is pure and separate from the component, so the server and the studio can validate an ad without loading the game.
- One lazy chunk per game (§11).

### 6.3 The six games and their settings

| Game | What the player does | Settings (defaults) | Chance? |
|---|---|---|---|
| `twenty-one` | A card game against the dealer: get closer to 21 without going over. Points only, no money, no chips with currency. | hands 1–3 (1), dealer stands on 17 | yes |
| `match3` | Swap tiles to match three of the brand's products or icons | moves 10–30 (20), target score, tiles = products + logo | no |
| `catch` | Catch the brand's products falling from the top, avoid the rest | seconds 10–30 (20), speed 1–3 (2), target catches | no |
| `spin` | Spin a branded wheel | 4–8 segment labels (≤ 16 chars each). The labels are decoration; the server decides (§9). | yes |
| `quiz` | Answer questions about the brand | 1–5 questions (≤ 80 chars), 2–4 answers each (≤ 40), one right; pass mark | no |
| `find` | Spot the brand's products among decoys before time runs out | items to find 1–3 (3), seconds 15–45 (30) | no |

The settings above are a starting point. **When the games are lifted, the website's actual settings win**, and this table is updated to match.

### 6.4 Lifting them into `qr/src/games/`, and keeping them in step

1. **Copy** `LT_IMP/src/games/` to `qr/src/games/` with only import paths changed. Record the website commit in `qr/src/games/SOURCE.md`.
2. **From then on, `qr` is the source.** The website's `src/games/` becomes a copy, with its own `SOURCE.md` naming the `qr` commit. Same pattern as the live demo's `demo-studio` port (`plans/demo_landing.md` §3), in the other direction.
3. **To sync:** diff the files listed in `SOURCE.md`, carry the changes over, update the commit, and play each game on a phone.
4. A game's settings change goes to `qr` first, because stored ads depend on it (§4.2).
5. **Open question:** a shared package (`@identicuz/games`) instead of copying. Copying is recommended while there are two repos and six small games; there's no package pipeline to keep up.

### 6.5 What the AI mascot reuses

The mascot's games (`ai_mascot(not_started).md` §9: spin, scratch card, memory match, quiz, catch) use the same `GameHost`, registry and reward service. Spin, quiz and catch are shared. Scratch card and memory match are added to the same registry when the mascot needs them, and become ad templates too.

---

## 7. Studio UI

A new kind in the studio's kind picker (`PAYLOAD_KINDS` in `src/lib/qr.ts`, which drives it today): `{ value: "ad", label: "Playable ad" }`. It's shown on every plan with an "Abundance" badge; below Abundance, choosing it opens the upgrade sheet.

### 7.1 Tabs (the dock's tabs, like Content · Style · QR code for Link Hubs)

| Tab | What's in it |
|---|---|
| **Game** | The six games as choice tiles (`choice-tiles.tsx`) with a short loop each. The chosen game's settings. Headline and how-to text. |
| **Brand** | Brand name, logo, three colours (`color-field.tsx`, with the contrast warnings), font pair, up to 3 products (image + name, `image-drop.tsx` + `crop-editor.tsx`). |
| **Goal** | App (App Store and Google Play links, button text) or website or checkout (URL, button text). End-card title and text. **Reward:** on/off, text, terms, single code or a pool (paste or CSV upload), caps (per day, total), start and end dates. UTM switch. |
| **Page** | The tile: title, subtitle, cover. **Placed on:** the creator's Link Hubs, each with a switch. The page's QR with **"Open the game straight away"** (`?play=1`), PNG/SVG as today. |

### 7.2 Preview

- The phone preview runs the **real game** from the draft, with a **Restart** button. Changing a colour or text restarts it. Editing a setting shows the start screen again.
- A toggle switches the preview between **Game** and **Tile on page**, which shows the chosen Link Hub with the Play tile in place.
- In the preview, the reward is simulated ("Your code will show here") and nothing calls the reward service.

### 7.3 Dock: Save and Actions

The same floating dock as the Link Hub studio (`studio-dock.tsx`): the tabs, **Save** with the unsaved dot, and **Actions**:
- **Play it** (full screen, test mode, not counted)
- **Open page** (the first page it's placed on)
- **Copy ad link** (`/a/<id>`)
- **Results**
- **Pause / Resume**
- **Duplicate**

Save follows MCP §5: the studio's Save publishes. Publishing an ad that's placed on a page updates that page's Play tile at once.

### 7.4 Results view

Opened from Actions, like the page analytics view, with the same period picker and CSV export.

- **Funnel:** tile views → opens → plays → finishes → button taps, with the rate at each step.
- **QR vs link** split for every step. Opens by `?play=1` are marked "from a QR or deep link".
- **Stores:** taps to the App Store, Google Play and the web fallback.
- **Rewards:** codes claimed, codes left, by day. A warning at 80% of the pool.
- **Median play time** and finish rate per game setting, so the creator can see if a game is too hard.
- **Plays this month** against `maxPlaysPerMonth`.

---

## 8. Smart app links

`GET /a/<id>/go?p=<pageId>` (the end card's button):

1. Load the ad (one query). If it can't be found, 302 to `/a/<id>`.
2. Pick the target:

| Visitor | Target |
|---|---|
| iPhone, iPod (UA) | `goal.appStore` |
| Android (UA) | `goal.playStore` |
| Anything else, or the store link is missing | `/a/<id>?from=go`: both store badges, plus a QR of `/a/<id>/go` for desktop visitors to scan with their phone |
| Website / checkout goal | `goal.url`, with `utm_source=identicuz&utm_medium=playable&utm_campaign=<ad id>` when `utm` is on |

3. Record a `cta` event (`store` set) and answer **302** with `Cache-Control: no-store` and `Referrer-Policy: strict-origin-when-cross-origin`.

**Details**
- **iPads** send a Mac user agent, so they get the fallback page. Its script checks `navigator.maxTouchPoints` and goes straight to the App Store.
- **In-app browsers** (Instagram, TikTok, Facebook) handle store links differently. Test each before launch; the fallback page's badges are the safety net.
- **Never an open redirect:** `/go` takes no URL parameter. It only ever sends people to the ad's stored, validated links.
- **Checkout with a reward:** the end card shows the code with **Copy code & go**. Putting the code into the checkout URL (Shopify's `/discount/<code>`) comes later with the Shopify integration.
- **Store links are checked when saved:** the App Store link through Apple's public lookup API (`itunes.apple.com/lookup?id=`), the Play link by format plus a fetch through the SSRF-guarded fetcher. A link that doesn't resolve can't be published.

---

## 9. Rewards (shared with the AI mascot)

### 9.1 The flow

```
Tap Play ─► game chunk loads ─► start screen (reward text + terms shown)
Start ─► invisible Turnstile ─► POST /api/play/start {adId, pageId, source, turnstile, claimId}
          server: plan allows it? ad live and in its dates? caps left? pool not empty?
          ─► { ticket, outcome: "win" | "none" }   (signed, 15 min)
Game plays to the known outcome
Finish ─► POST /api/play/finish {ticket, durationMs, score}
          server: signature, not used before, same visitor, durationMs ≥ minFinishMs, in time
          ─► claim one code atomically ─► { code, text, expiresAt }
End card shows the code + Copy + the goal button
```

- **Ads without a reward never call the play API.** Their funnel comes from beacons only (§10), so they cost nothing extra.
- **The ticket** is HMAC-SHA256 over `{playId, adId, pageId, visitor, issuedAt, minFinishMs, outcome}` with a new secret, `IMPRINT_PLAY_SECRET` (server env names keep the `IMPRINT_` prefix, `payments.md` §8). It's also stored in `ad_plays`, so it can only be used once.
- **`finish` is idempotent per ticket.** Calling it again returns the same code.
- **Claiming a code** is one statement: `update reward_codes set claimed_at = now(), play_id = … where id = (select id … where claimed_at is null limit 1 for update skip locked) returning code`. Two finishes can't get the same code.

### 9.2 Fairness

- **The server decides, the game animates** (`ai_mascot(not_started).md` §9). Spin lands on the segment the server picked, and Twenty-One ends on a winning or "well played" hand.
- **"Everyone who finishes wins" for every game at launch** (P8). Losing a hand of 21 still finishes the game, and the end card says "You still earned it".
- **Timing check:** `minFinishMs` per game and setting (e.g. a 20-second catch can't finish in 5). The check is generous; it stops scripts that skip the game, not slow or fast players.
- **No chance mode in v1** (only some players win, with odds). It needs rules text and is regulated as a prize draw in many countries. Open question 2.

### 9.3 Caps

| Cap | Default | Where |
|---|---|---|
| Rewards per visitor per ad | 1 | `reward_pools.per_visitor_max` |
| Plays per visitor per ad per day | 10 (more plays, no more rewards) | rate limit |
| Rewards per day | owner-set, off by default | `reward_pools.daily_max` |
| Rewards in total | owner-set, or the pool size | `reward_pools.total_max` |
| Start and end dates | optional | `ads.starts_at`, `ends_at` |
| Start requests per IP | 30 / 10 min | edge rate rule on `/api/play/*` + `enforceLimit` |

- **When a cap is reached, the game still plays.** The start screen says "All rewards have been claimed" (or "Come back tomorrow"), and the button still works.
- An empty pool emails the owner, and the Results view shows it.

### 9.4 Who is "a visitor" (without cookies, P10)

- `visitor` = an HMAC of the IP and user agent with a **stable** secret, kept only for the campaign plus 90 days. (Page analytics' visitor hash is per page and rotates; it can't link days.)
- `claimId` = a random id in `localStorage`, written only when the visitor taps Start on a reward game. That's storage for a service they asked for, which is usually "strictly necessary" under ePrivacy rules. **Get a legal check** (open question 4).
- A claim needs a `claimId` that hasn't claimed on this ad yet. The `visitor` hash is a second check: one IP and browser can claim up to 5 times per day per ad, so a shared connection (an office, a café's Wi-Fi) doesn't block real people, but one script clearing its storage can't farm codes.

### 9.5 Prize-promotion law

The owner is responsible, through the terms. What the product does to help:
- **Only "instant win for everyone" at launch.** Most places treat it as a discount offer, not a lottery.
- **No purchase is ever needed to play** or to get the code.
- **The terms text is shown before play** and on the end card: what the reward is, its expiry, one per person, any minimum spend.
- **No real-money gambling advertisers** (casinos, betting), whatever the game. Twenty-One and Spin use points and branded wheels only. Stated in the content policy (§13).
- Rules differ by country: Italy's *operazioni a premio*, US "no purchase necessary" rules. **Get a legal check per launch market**, the same one the AI mascot's games need.

---

## 10. Analytics

**Events**

| Event | When | Recorded by |
|---|---|---|
| `impression` | the tile is at least half on screen, once per page view | beacon to `/api/e` |
| `open` | the game opens (tap or `?play=1`; `deep` marks the second) | beacon |
| `start` | Start on the start screen | beacon (reward games: `/api/play/start`) |
| `finish` | the end card shows | beacon (reward games: `/api/play/finish`) |
| `cta` | the goal button | `/a/<id>/go`, on the server |

**Extending `/api/e`** (`src/routes/api/e.ts`, `src/lib/analytics.server.ts`)
- A new body shape: `{ t: "ad", ad, page, e, source, deep?, ms? }`. `sanitizeEvent` gets a sibling, `sanitizeAdEvent`, and anything else is still dropped.
- Same rules as page events: always 204, same-site only, bots dropped, the burst and per-page limits, the owner's own plays not counted.
- The server checks that the ad exists, is kind `"ad"`, and is placed on that page. Otherwise the event is dropped.
- For reward games, beacon `start` and `finish` are ignored, because the play API writes them. They're never counted twice.
- **QR vs link** comes from the page visit's `?s=q` (`use-page-tracking.ts`), passed along with each ad event.
- **The button tap is counted on the server** by `/go`, because a beacon fired while the page navigates away is often lost.

**Plays** in the studio and in `maxPlaysPerMonth` are `start` events.

**MCP:** `get_page_stats` (MCP §3) returns ad stats for an ad id: the funnel, QR vs link, stores, rewards.

---

## 11. Performance budgets

| Budget | Target |
|---|---|
| A page with a Play tile | Same LCP and Lighthouse score as without. The tile is a cover image and text, no game code. |
| `GameHost` shell | ≤ 15 KB gzip, loaded with the first game |
| Each game chunk | **≤ 60 KB gzip**, its own art included (brand images load separately) |
| Tap to start screen | ≤ 1 s on a mid-range phone on 4G. The chunk is prefetched when the tile is on screen and the browser is idle, unless Save-Data is on. |
| Frame rate | **60 fps on mid-range phones** (a Moto G-class Android, an iPhone SE 2): ≤ 8 ms of script per frame, no layout work in the loop, canvas DPR capped at 2 |
| Images | Decoded (`img.decode()`) before Start, so the first frames don't stutter |
| Memory | ≤ 50 MB while playing |
| Hidden tab | The loop stops (`visibilitychange`) |

- **No game engine libraries** (Phaser, Pixi). Canvas 2D or DOM only, which fits the budget.
- CI's bundle report (`infrastructure.md` §6.2) lists each game chunk and fails over 60 KB.
- The public page's database budget doesn't change (§3.2).

---

## 12. Accessibility

- The game opens in a **dialog**: focus moves in and is trapped, Esc and a visible ✕ close it, focus returns to the tile.
- **Every game can be played by keyboard** (arrows, Enter, Space) and by touch.
- **Relaxed mode** in every game: no timer, bigger targets, slower speed. A "Relaxed mode" switch is on the start screen. A relaxed finish counts like any other for the reward. The timing check (§9.2) only sets a minimum, so it never blocks a slow player.
- **Reduced motion:** the wheel snaps instead of spinning, falling items move slower and don't trail, confetti is off.
- **Score and time** are announced through an `aria-live` region, not every frame: on change, and at 10 s and 5 s left.
- **Contrast** is enforced on brand colours (§4.1). Game pieces have shapes or icons as well as colours.
- **Sound** is off by default, with a toggle.
- **Skip game** is always on the start screen and the HUD. It goes to the end card with the goal button (no reward).
- The tile has a real button with the label "Play: <tile title>".

---

## 13. Moderation and brand safety

- **Protected names** (`plans/protected-names.md`): if `brand.name` matches a protected company name and the account isn't that verified company, the ad can't be published. The studio links to "Is this your company?".
- **Links:** every goal URL goes through the Web Risk check. Store links must be real App Store and Google Play links (§8).
- **Images:** the existing upload pipeline (sniffed, metadata stripped, size-capped, `src/lib/images.ts`).
- **Content policy** (in the terms): no real-money gambling, no adult content, no weapons, no tobacco or vaping, no alcohol ads without an age notice, no medical claims, no impersonation. Twenty-One and Spin never show currency.
- **Children:** v1 collects no personal data from players (the code shows on screen). An email copy of the code comes later, with consent and an age line.
- **Report this ad** on the start screen and end card, feeding the existing report and suspend queue (`payments.md` §7). An admin can pause an ad (`paused_reason = 'moderation'`), which hides its tile everywhere and logs to `admin_actions`.
- **Publishing logs** `ad_published` in `security_events`, so the owner sees it in the Security panel, including AI publishes.
- **CSP:** no change for pages with ads that have no reward. Pages with a reward ad add Turnstile to `script-src` and `frame-src`, only on those pages, the same per-page approach as `ai_mascot(not_started).md` §8.
- **Shared domain reputation** (`landing.md` §3.2): ads are one more kind of user content on `identicuz.com`, so the same Safe Browsing risk applies.

---

## 14. Entitlements and plans

**New fields** (`src/lib/entitlements.ts`, built from `src/lib/plans.ts`, `payments.md` §5.3):

| Field | Creator | Pro | Abundance |
|---|---|---|---|
| `playableAds` | false | false | **true** |
| `maxAds` (published at once) | 0 | 0 | **10** |
| `maxPlaysPerMonth` | 0 | 0 | **50,000** |

- The numbers are proposals (open question 1). Drafts don't count against `maxAds`.
- **Over `maxPlaysPerMonth`:** the game still plays and the button still works, but **rewards pause** until the next month. The owner is emailed at 80% and 100%. Hiding the game would punish the brand for success.
- Like every unbuilt feature, `playableAds` stays `false` everywhere until it ships.

**Downgrade or lapse below Abundance** (`payments.md` §5.2: "switched off on public pages; settings are kept"):
- Play blocks are left out of the pages. The rest of each page is unchanged, and its QR keeps working (P4).
- `?play=1` is ignored. `/a/<id>` says "This game isn't available right now".
- `/a/<id>/go` **keeps redirecting** to the goal, so links already shared don't dead-end.
- The play API returns `PLAN_REQUIRED`. Codes already given out stay valid; that's between the brand and its customers.
- Ads, pools and stats are kept. The studio shows them read-only with "Upgrade to Abundance". Upgrading again brings everything back at once.
- A full lapse takes pages offline anyway (`payments.md` §5.3).

---

## 15. MCP tools

Added to `plans/mcp.md` §3 when this is built. All need Abundance, otherwise `PLAN_REQUIRED`. They use the existing scopes, go to the ad's draft, take `base_revision`, and return the new revision plus warnings, like `edit_draft`.

| Tool | Scope | Notes |
|---|---|---|
| `create_ad` | write | `game`, optional `brand`, `copy`, `goal`. Starts unpublished. Counts against "new pages" (10/day). |
| `set_game` | write | `game` and `settings`. Validated by the game's `sanitizeSettings`. |
| `set_brand` | write | name, colours, font, products. Logo and product images come through `add_image` (purpose `logo` or `product`). |
| `set_copy` | write | headline, how-to, end title and text, tile title and subtitle |
| `set_goal` | write | app (store links, button text) or website / checkout (URL, button text). Store links are checked as in §8. |
| `set_reward` | write | on/off, text, terms, a **single** code, caps, dates. **Code pools are studio-only**: bulk codes are close to money and stay out of AI chats. |
| `place_on_page` | write | `ad_id`, `page_id`, optional position. Edits the **page's** draft (adds or moves the Play block). |
| `publish_ad` | publish | Publishes the ad, and any page draft that `place_on_page` changed. The change summary lists the goal URLs and the pages it appears on. |

- `get_page` / `list_pages` return ads too (kind `"ad"`). `get_page_stats` returns the ad funnel (§10). `preview_page` returns a signed link that plays the draft.
- `get_design_guide` gains the six games, their settings and limits, with one example each.
- **The pitch:** "Claude, make a catch game for my coffee app, in my brand colours, with 10% off for everyone who finishes, and put it on my page."
- The website's scripted demo shows these exact tool names, so they should stay as written.

---

## 16. Phases

All of them come after the prerequisites in **Status**.

| # | What | Size |
|---|---|---|
| PA0 | **Lift the games** into `src/games/` (§6.4), `GameHost`, registry, `SOURCE.md` in both repos. Unit tests for each `sanitizeSettings` and `minFinishMs`. No UI yet. | S–M |
| PA1 | **Ads without rewards:** the `"ad"` kind, `sanitizeAd`, migration (`ads`, `ad_events`, the `kind` CHECK), studio tabs and preview, the Play block (all four registry parts), `?play=1`, `/a/<id>`, `/a/<id>/go`, the beacons. Staging only, behind a flag. | L |
| PA2 | **Rewards:** the play API on the shared reward tables (built in mascot M4, or here if the mascot slips), tickets, caps, the claim id, Turnstile CSP per page, the end card with code. | M |
| PA3 | **Results view** + CSV, `playableAds` / `maxAds` / `maxPlaysPerMonth`, the downgrade rules, the 80% / 100% emails, the moderation pause. | M |
| PA4 | **MCP tools** (§15) + `get_design_guide` + stats. | S–M |
| PA5 | **Launch:** the legal check, in-app browser tests, the website flips Playable ads from "Coming soon" (`landing.md` D9), the `/playable-ads/examples` games link to real ads. | S |
| Later | Scratch card and memory match (with the mascot), custom games in the sandbox (MCP phase E), Stripe / Shopify unique codes, an email copy of the code, A/B tests of two games, exporting an ad as an HTML5 playable for ad networks. | — |

**Critical files to touch, when it's time**
- `src/lib/creations.ts` (kind, `PageItem`, `sanitizeLinksPage`, `creationPath`)
- `src/lib/link-hub.ts` (`PageBlock`, `pageBlocks`)
- `src/lib/bento.ts` (the Play block takes the hero)
- `src/lib/qr.ts` (`PAYLOAD_KINDS`)
- `src/lib/entitlements.ts`, `src/lib/plans.ts`
- `src/lib/analytics.ts`, `src/lib/analytics.server.ts`, `src/routes/api/e.ts`, `src/components/use-page-tracking.ts`
- `src/lib/creations.functions.ts` (`getPublicCreation` loads placed ads)
- `src/routes/l/$id.tsx` (`?play=1`), `src/components/public-page.tsx` (the Play tile and the game dialog)
- `src/components/qr-generator.tsx`, `src/components/studio/studio-tabs.ts`, `studio-dock.tsx`, `page-preview.tsx`
- `src/start.ts` (per-page CSP for Turnstile)
- New:
  - `src/games/*`
  - `src/lib/ads.ts` (types, `sanitizeAd`, `serializeAd`, `parseAd`)
  - `src/lib/play/*.server.ts` (tickets, claims, caps; shared with the mascot)
  - `src/routes/a/$id.tsx`, `src/routes/a/$id.go.ts`, `src/routes/api/play.start.ts`, `src/routes/api/play.finish.ts`
  - `src/components/studio/ad-*.tsx`

**Reuse:** `clipGraphemes`, `normalizeLinkUrl`, the theme's contrast helpers, `insertImage` and the upload pipeline, `crop-editor`, `choice-tiles`, `color-field`, `image-drop`, `fold-section`, `enforceLimit` / `DB_LIMITS`, `clientKey`, `withTransaction`, `fetchLinkPreview` + `isBlockedAddress`, `logSecurityEvent`, the report queue, the analytics CSV export, the MCP drafts and versions service.

---

## 17. Changes to the other plans (made when this starts)

- **`plans/mcp.md` §3:** the eight tools in §15; `get_design_guide` lists the games; `add_image` gains purpose `product`.
- **`plans/infrastructure.md` §2 and §4.2:** app routes `identicuz.com/a/*` and `/api/play/*`; an edge rate rule on `/api/play/*`; the `IMPRINT_PLAY_SECRET` secret per environment; `ad_events` in the retention job (§4.8, §5.4).
- **`plans/payments.md` §5.3:** `maxAds` and `maxPlaysPerMonth` beside `playableAds`. Renumber `0017_billing` / `0018_admin`, since `0017` is taken.
- **`plans/ai_mascot(not_started).md` §9 and §11:** use `reward_pools` / `reward_codes` / `reward_claims` and `/api/play/*` instead of `campaigns`, `campaign_codes`, `campaign_claims` and `/api/campaign/start`. A mascot campaign is a pool with `owner_kind = 'campaign'`.
- **`plans/landing.md` §4.1 and §11:** this plan exists now. The six games replace the "tap-to-catch, spin and win, quiz, choose-your-path, find-the-product" list. Choose-your-path is not in v1.
- **`plans/usernames.md`:** nothing. `/a/` is a path, not a username.

---

## 18. Open questions

1. **Plan numbers:** `maxAds` 10 and `maxPlaysPerMonth` 50,000 on Abundance, or other numbers. Plays cost us little (static chunks, two small API calls for reward games), so the cap is mostly about fairness.
2. **Chance mode** (real odds, only some players win) for Spin and Twenty-One: leave it out of v1 (recommended), or add it with owner rules text and a per-market legal check.
3. **Twenty-One at all:** keep it (recommended: points only, no currency, gambling advertisers banned), or drop it because a card game near ads may look like gambling to app stores and regulators.
4. **The claim id in `localStorage`** without a consent banner: confirm with a lawyer that it counts as strictly necessary.
5. **Copying the games between repos** (recommended) or a shared package.
6. **`/a/<id>` as a full playable page** (shareable on social without a Link Hub), or only the fallback page (recommended for v1).
7. **HTML5 export for ad networks** (Google, Meta, AppLovin, Unity): a big market and good for "playable ads for app installs" searches, but a different product with its own rules. Later, or never?
8. **Store link checks:** Apple's lookup API and a Play page fetch at save time (recommended), or format checks only.
9. **More than one Play block per page**, or one (recommended).
10. **Prefetching the game chunk** when the tile is on screen (recommended) or only on tap, for pages viewed mostly on slow connections.

---

## Verification (when built)

- **Unit tests** (`node:test`, each file added to the list in `package.json`):
  - `sanitizeAd`: every limit, contrast fixes, store-link formats, reward code characters; `parseAd` of a v1 document with missing fields
  - each game's `sanitizeSettings` and `minFinishMs`
  - tickets: a forged signature, an expired ticket, a reused ticket, a different visitor, a too-fast finish
  - caps: per visitor, per day, total, dates, an empty pool
  - the Play block: one per page, the hero in bento, a foreign or missing ad left out
- **Integration** (`wrangler dev` + Postgres): 200 parallel finishes on a 100-code pool give out exactly 100 different codes; `/go` never redirects anywhere but the stored links; a downgraded account's pages render without the tile and `?play=1` is ignored; the owner's own plays aren't counted.
- **Performance:** Lighthouse on a page with and without a Play tile (no change); each game chunk under 60 KB in the CI report; a 60 fps trace on a mid-range Android and an iPhone SE.
- **Accessibility:** each game by keyboard only; relaxed mode earns the reward; reduced motion; a screen-reader pass of the dialog and end card.
- **Playwright (Edge):** studio tabs → Save → the tile on the page → play → end card → `/go`, on mobile and desktop, with before/after screenshots. Real iPhone and Android for store redirects, including the Instagram and TikTok in-app browsers.
- **Red team on staging:** scripted finishes without playing, Turnstile replay, code farming from one IP, an ad pointing at a phishing URL, a protected brand name.
