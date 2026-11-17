# Playable ads live demo on the website

## Status

**Built (2026-11-06)** in the website repo (`inspo/LT_IMP`, GitHub `identicuz-landing`), on branch `playable-ads-demo`. Nothing in this repo (`qr`) was changed for it apart from this file and `plans/playable-ads.md`.

- **The real feature is not built.** The studio has no playable-ad code. `plans/playable-ads.md` is the plan for building it.
- **No port.** Unlike the Link Hub demo (`plans/demo_landing.md`), there was nothing to port. The ad studio and the six games were written new in the website repo:
  - They use the ported studio's parts and look.
  - The games (`LT_IMP/src/games/`) are written as product code, to become the studio's first templates (`playable-ads.md` §6).

---

## 1. What a visitor gets

The `/playable-ads` feature page has a new section right under the hero, "Pick. Brand. **Play.**". The hero has a "Try the live demo" link to it.

1. **Quick preview, drawn on the page:**
   - pick one of the six games, a colour set and a brand name
   - a drawn phone shows the ad's start screen
   - a drawn end card shows the reward and the button
   - this part is prerendered, so crawlers see it
2. **Start the live demo:**
   - **On a phone** (iPhone) or **On a laptop** (MacBook), as in the Link Hub demo
   - below 768px it goes straight to the phone
3. **The ad studio runs in the device**, starting from the picks. It has four dock tabs:
   - **Game:**
     - the six game tiles
     - that game's rules: hands, moves and target, round length and speed, prizes, quiz questions, finds and time
   - **Brand:**
     - name, logo, title font
     - three colours, with swatches
     - up to 3 product photos, which become game pieces
     - the start screen's headline and how-to line
   - **Goal:**
     - App install (an App Store link plus a Google Play link, as one smart link), Website or Checkout
     - the button label
     - the reward (text and code, on or off)
     - the end card's title and line
   - **Page:**
     - the Play tile's title, subtitle and cover
     - the page's bio, theme preset and up to 3 links
     - **Results**: plays, finishes and button taps from this browser
4. **The preview is the real game.**
   - On a laptop it sits beside the form; on a phone a **Preview** pill above the dock opens it in a sheet.
   - It restarts after each change, once typing settles.
   - A Start screen / End card switch shows the end card while its copy is edited.
5. **Save** in the dock, then **Actions → Open page** shows the brand's page:
   - its heading and the **Play tile** first, in the bento hero's shape and the brand's colours, with the game, its length and the reward
   - the links under it, in the bento grid
6. **Tap Play.** The game opens full screen on the phone, or as a portrait card over the page on the laptop. It runs start screen → HUD → game → end card, with the reward code and Copy, the button, and Play again.
   - The button shows a toast instead of leaving, e.g. "On your live ad this opens example.com".
   - For app installs the toast reads "…the App Store on iPhone, Google Play on Android".
   - Plays, finishes and taps are counted for Results.
7. **Mobile ⇄ Desktop**, **Reset demo** (a modal) and **Make it yours** work as in the Link Hub demo.
   - The two demos keep separate storage, and each Reset clears only its own.

### The AI assistant

It's the same panel as the Link Hub demo: "**Your AI** · Connected to Identicuz via MCP", scripted, with the mascot. Each of the six prompts is a fictional brand with one game:

| Prompt | Brand | Game | Goal | Reward |
|---|---|---|---|---|
| Mobile game · installs | Orbit Garden | Match 3 | App install (smart link) | 500 free gems, `ORBIT500` |
| Sneaker shop · checkout | Kickform | Twenty-One | Checkout | 15% off, `KICK15` |
| Café · free pastry | Juniper Café (the Link Hub demo's café) | Spin to win | Website (ordering) | Free pastry, `SPINJUNIPER` |
| Festival · tickets | Northshore Fest | Quiz | Website (tickets) | 20% early-bird, `SHORE20` |
| Juice brand · website | Brightpress | Catch | Website (shop) | Buy one get one, `PRESS2FOR1` |
| Fashion shop · checkout | Loom & Line | Find it | Checkout | 10% off, `LOOM10` |

- **Each run** has 9 tool-call cards, named after the MCP tools proposed in `playable-ads.md` §15:
  `create_ad`, `set_brand` ×3, `set_copy`, `set_game`, `set_goal`, `set_reward`, `place_on_page`.
- **Live fill:** the studio fills as the cards tick. The right tab opens, the section unfolds, the field types in and glows, and the preview switches to the end card while the reward is written.
- **When it finishes**, **Save it** (`publish_ad`) and **Play it on my page** open the page with the game already running.
- **Rewards follow the plan's fairness rule** (`playable-ads.md` §9.2): **everyone who finishes gets the reward**. In Spin and Twenty-One, chance only decides what's shown.

---

## 2. How it's built

### Decisions

| # | Decision | Why |
|---|---|---|
| P1 | **New code, not a port.** The ad studio (`LT_IMP/src/ad-studio`) imports the ported studio's parts from `src/demo-studio` and changes none of them. | `qr` has no playable-ad code, and the ported studio should stay a faithful copy. |
| P2 | **The games are product code** (`LT_IMP/src/games`): typed `PlayableAd` in, `GameEvent` out, no demo imports beyond `imageSrc` and the theme's font pairs. | They're meant to be lifted into `qr/src/games` as the first templates (`playable-ads.md` §6.4). |
| P3 | **On `/playable-ads`, not the home page.** | The home Demo stays focused on Link Hub; the feature page gets something to try. |
| P4 | **The same shell as the Link Hub demo.** `LiveDemoShell` takes a config (embed path, scripts, copy, reset). | One device stage, nav handling, assistant and reset modal for both. |
| P5 | **Stored separately** under `identicuz-demo:ad:` (and uploads under `identicuz-demo:ad:img:`). | A Link Hub save prunes `identicuz-demo:img:` keys it doesn't use, and each Reset clears only its own demo. |
| P6 | **Outcomes decided before play** (`src/games/runtime/outcome.ts`), locally. | It mirrors the server rule in `playable-ads.md` §9 (`POST /api/play/start`); the demo has no server. |

### Routes

| Route | What | Component |
|---|---|---|
| `/embed/ad-studio` | the ad studio | `src/ad-studio/components/ad-studio.tsx` |
| `/embed/ad-page` | the saved ad on its page (`?play=1` opens the game) | `src/ad-studio/components/ad-page.tsx` |
| `/embed/games-lab` | a test bench for the six games, from the games build | `src/routes/embed/games-lab.tsx` |

- All three are `ssr: false` and `noindex`, and `/embed/` is disallowed in `robots.txt`.
- **Stylesheets:**
  - The embeds load `src/ad-studio/styles.css`, which imports `src/games/styles.css`, which in turn imports the ported studio's stylesheet. Each adds its own folder to Tailwind's scan.
  - The site's `src/styles.css` adds `@source not` for `ad-studio` and `games`.

### Files (website repo)

| Path | What |
|---|---|
| `src/games/types.ts`, `settings.ts` | The `PlayableAd` model; defaults, clamping (`normalizeSettings`), switching games |
| `src/games/runtime/` | `GameHost` (start screen → HUD → game → end card), `registry.ts` (names, icons, lazy loaders), `contract.ts`, `outcome.ts`, `brand.ts` (the `--game-*` CSS variables), `use-game-loop.ts` |
| `src/games/games/*.tsx` | The six games, one lazy chunk each (1.5–3.2 KB gzipped) |
| `src/ad-studio/lib/` | `ad-draft.ts` (draft = ad + host page, starting copy, limits, `sanitizeDraft`), `ad-store.ts` (browser save, uploads, stats), `cta.ts` (the button's toast), `ad-tabs.ts` |
| `src/ad-studio/components/` | `ad-studio.tsx`, `ad-fields.tsx` (the four tabs), `ad-dock.tsx` (the studio dock's parts with ad tabs), `ad-page.tsx` (page, Play tile, full-screen game) |
| `src/ad-studio/assistant/` | `ops.ts` (`AdOp`), `run-ad-ops.ts` (plays them visibly), `scripts.ts` (the six brands) |
| `src/components/demo/live-demo-shell.tsx` | The shared shell; `live-demo.tsx` (Link Hub) and `live-ad-demo.tsx` (ads) are configs |
| `src/components/demo/device-choice.tsx` | The phone or laptop step, shared |
| `src/components/sections/playable-demo.tsx` | The `/playable-ads` section (idle preview, choice, lazy live demo) |
| `src/content/playable-demo.ts` | The idle demo's games and colour sets (no game code) |

**Changes to shared demo code** (none change how the Link Hub demo behaves):
- the bridge types and `useStudioBridge` are generic over the op type, and `navigate` takes `play`
- `AssistantPanel` takes scripts, a save step and copy as props
- `ResetDialog` takes its copy
- `DeviceStage` takes the iframe title
- `run-ops.ts`'s helpers moved to `run-helpers.ts` for both runners
- `images.ts` reads `up-ad-…` uploads from the ad key
- `demo-images.ts` has 24 more checked Unsplash photos

### The bridge

The same messages as the Link Hub demo (`demo_landing.md`), with `ToStudio<AdOp>`:
- `run {runId, ops: AdOp[]}`, `stop`, and `navigate studio|page {play?}`
- back from the frame: `ready`, `state`, `op-done` and `run-done`

### Storage (visitor's browser only)

| Key | What |
|---|---|
| `identicuz-demo:ad:saved` | the saved ad and its page |
| `identicuz-demo:ad:draft` | unsaved edits (restored on reload) |
| `identicuz-demo:ad:stats` | plays, finishes, button taps |
| `identicuz-demo:ad:img:up-ad-…` | uploaded logo, products, cover (pruned on save) |

---

## 3. Open items

- [ ] When the studio feature starts, lift `LT_IMP/src/games` into `qr/src/games` (`playable-ads.md` §6.4). The website demo then imports or re-syncs from there, the way `src/demo-studio` follows the studio.
- [ ] `/embed/games-lab` is a developer test bench. Keep it (it's noindex) or remove it before release.
- [ ] Update `services.ts` copy for `/playable-ads` if the demo changes what the page should promise (it says "coming soon"; the demo footnote says the same).
- [ ] Optional: link the home page's features card or FAQ answer to `/playable-ads#try`.
- [ ] Optional: a `/playable-ads/examples` page (`landing.md`) can reuse the six brands' saved ads as fixed examples.

---

## Verification (done 2026-11-06)

- `tsc --noEmit` clean. ESLint clean for the new code. `vite build` passes.
- **Bundle split:**
  - The `/playable-ads` page prerenders the idle section's text.
  - The page's chunk has no game, ad-studio or demo-studio code, only the route tree's lazy references.
  - The site CSS has no game or studio classes.
  - `/embed/ad-*` prerender to `noindex` shells.
- **In the browser:**
  - The Link Hub demo still runs: a script starts, Stop works, and the Reset modal shows its own copy.
  - The ad studio opens from the idle picks; Save keeps the ad, and the dock shows Saved.
  - The page shows the Play tile; the game opens full screen.
  - Spin played to the end card, with the reward code; the button showed the toast, and plays, finishes and taps were counted.
  - On the MacBook, the café script ran all 9 tool calls, then Save it → Play it on my page opened the page with the game running.
- **Not run end to end here:** the other five scripts, and each game played to its end card in the studio (the games build checked them on its own test bench). There's no test runner in the website repo.
