# Identicuz live demo on the landing page

## Status

**Built (2026-11-06)** in the website repo (`inspo/LT_IMP`, GitHub `identicuz-landing`), on branch `live-demo`. Nothing in this repo (`qr`) was changed for it.

This plan **replaces decision D5 and §6.1 in `plans/landing.md`**, which planned the demo as an iframe of a new studio route (`/embed/demo`). That route is not needed and should not be built. `landing.md` still describes the old idea until it's updated.

---

## 1. What a visitor gets

The home page's Demo section ("Pick. Style. **Scan.**") keeps its quick preview: template, theme and title, the drawn phone and the QR card. Under it is a new **Start the live demo** button.

1. **Pick a device.**
   - On a laptop or tablet: two tiles, **On a phone** (iPhone) or **On a laptop** (MacBook).
   - Below 768px it goes straight to the iPhone, because a laptop that small couldn't be used.
2. **The real studio runs in the device**, starting from the template, theme and title picked in the preview:
   - Link Hub editing: page details, links, headers, text, covers, socials, every Style setting, the QR code tab.
   - The live preview.
   - The floating dock: Content, Style and QR code tabs, Save with the unsaved dot, and Actions.
3. **Save** in the dock. The page is saved in the visitor's browser.
4. **Actions → Open page** shows the saved page inside the device: the bento grid, the List/Cover/Bento switch, the share dock and the QR sheet. Tapping a link shows a toast ("On your live page this opens twitch.tv") instead of leaving the demo. A pill leads back to the studio.
5. **Mobile ⇄ Desktop** switches at any time without losing anything. The same document is reframed, not reloaded.
6. **Make it yours** opens the studio (`STUDIO_URL`, the staging studio for now).
7. **Reset demo** asks in a modal, then clears everything the demo kept and restarts it.

### The AI assistant

A chat panel beside the device acts as "**Your AI** · Connected to Identicuz via MCP". It shows what a creator's own LLM (Claude, ChatGPT…) would do through the MCP server in `plans/mcp.md`. **It's scripted; no model is called**, and the input box says so.

- **Mascot:** the favicon, animated. The finder square and the lime dot are the eyes, and the black bar is the mouth. It blinks while idle, its lime eye pulses while it thinks, its mouth moves while it talks, and it smiles when it's done. It stays still with reduced motion.
- **Five prompts:**
  - **Twitch & Kick streamer** (PixelVex)
  - **Content creator** (Mila Rhodes)
  - **Café / Restaurant** (Juniper Café)
  - **Musician** (Nova Lane)
  - **Freelancer / Portfolio** (Theo Park)
- **Each prompt:**
  1. The prompt types itself in and the mascot replies.
  2. 16–20 **tool-call cards** follow, named after the planned MCP tools: `create_page`, `edit_draft · set_profile`, `add_block`, `add_social`, `set_theme`, `set_layout`. They tick off one by one.
  3. Meanwhile the studio fills itself: the right tab opens, the section unfolds, the field scrolls into view, the text types in and the field glows orange.
  4. It ends with **Save it** (`publish_page`) and **Open my page**.
- **Stop** halts a run. Everything added so far stays in the studio.
- **Every page:**
  - a featured link (the bento hero tile)
  - links with and without covers, so every tile shape appears
  - a header that splits the grid
  - 3–5 social profiles
  - a full theme (preset, font, corners, cards, backdrop, header) and the bento layout
  - all within the free plan's limits
- **Kick and Discord** aren't among the studio's 21 social platforms, so they are link tiles.

---

## 2. How it's built

### Decisions

| # | Decision | Why |
|---|---|---|
| L1 | **Port the studio into the website** (`LT_IMP/src/demo-studio`, from qr commit `4c42cb3`), **not** an iframe of the deployed studio | `qr` stays untouched. The demo works with no studio deploy, no account and no server. Saving and "found" covers run in the browser. |
| L2 | **Show the port in an iframe of the website's own routes** (`/embed/studio`, `/embed/page`) | Inside an iframe, the studio's viewport media queries and its fixed dock measure the device screen, so the real phone and desktop layouts just work. The studio's Tailwind tokens and fonts never mix with the site's. It's the same origin, so `postMessage` and storage need no CORS or CSP work. |
| L3 | **Load the studio only on "Start the live demo"** | `LiveDemo` is `React.lazy`, so the home page ships no studio code or CSS. Crawlers see the preview and its text. |
| L4 | **The assistant lives outside the device** | In the real product the AI is the creator's own LLM over MCP, not a studio feature. |
| L5 | **Stock photos hotlinked from Unsplash** (29 checked URLs, `demo-images.ts`) | Nothing to host. Unsplash serves CORS, so "Find again" can turn one into an upload. |
| L6 | **Everything is saved in the visitor's browser** | Nothing goes online. "Reset demo" clears it. |

### Screens and sizes

| Device | Studio laid out at | Frame |
|---|---|---|
| iPhone | 390px wide (iPhone 15) | `PhoneFrame` (split out of the drawn `Phone`), a 9:41 status bar and the Dynamic Island |
| MacBook | 1024px wide (the studio's two-column breakpoint), MacBook screen ratio | `MacbookPro` SVG (from 21st.dev, with a fixed viewBox and a unique clip id), a browser bar showing `studio.identicuz.com` or `identicuz.com/@you` |

- The studio is scaled to fit the drawn screen.
- **The site's nav stays fixed and unchanged.** The demo measures where the nav ends, scrolls its toolbar just under it, and sizes the device to the room left in the window (`--demo-room`). The whole device and panel are visible at 1440×900, 1366×680 and 375×812.

### Routes

- **Marketing pages** moved under a pathless layout, `src/routes/_site.tsx` + `_site/*`. URLs are unchanged.
  - The layout brings the site's stylesheet, the Montserrat preload, the nav and the footer.
  - `__root.tsx` is now only the bare document.
- **`/embed/studio` and `/embed/page`** are outside that layout.
  - `ssr: false`, so the prerender writes an empty shell.
  - `robots: noindex, nofollow`, and `Disallow: /embed/` in `robots.txt`.
  - They load `src/demo-studio/styles.css` (qr's `styles.css`, scanning only that folder). The site's CSS has `@source not "./demo-studio"`.

### The bridge (parent ⇄ device)

`src/demo-studio/assistant/types.ts`. Every message is checked for origin and sender.

| Direction | Messages |
|---|---|
| Landing page → studio | `run {runId, ops[]}`, `stop`, `navigate studio\|page` |
| Studio → landing page | `ready {view}`, `state {view, dirty, saved, status}`, `op-done {index}`, `run-done {stopped}` |

- `assistant/run-ops.ts` plays each op through the studio's own state. The preview, Save and the dirty dot behave as if the visitor typed.
- Small `data-demo-field` and `data-demo-section` markers in the ported fields let the runner find each field.
- Scrolling inside the frame uses `scrollInFrame`, because `scrollIntoView` would also scroll the landing page.

### What was ported, and what was replaced

The full file map is in `LT_IMP/src/demo-studio/SOURCE.md`. In short:

- **Copied** with only import paths changed: about 70 files.
  - the pure libs: theme, bento, link-hub, creations, socials, templates…
  - the studio fields, dock, preview and fold sections
  - the public page renderer
  - the UI primitives
- **Small `// demo:` edits:**
  - the dock's Actions: Open page stays in the frame, Analytics points to the studio, My creations becomes Make it yours
  - demo wording in the save toasts and the page status
  - the assistant markers
- **Replaced:**

| Demo file | Instead of |
|---|---|
| `components/demo-studio.tsx` | `qr-generator.tsx`: Link Hub only; no accounts, tours or leave guard |
| `components/demo-page.tsx` | `routes/l/$id.tsx` |
| `lib/creations.functions.ts` | the server functions: `saveCreation` and `findCover`, played in the browser with the same shapes |
| `lib/phone.ts` | small stand-ins; libphonenumber-js isn't needed without contact pages |
| `lib/images.ts` (edited) | `demo-…` ids are Unsplash photos, and `up-…` ids are uploads kept in localStorage |

### Storage (visitor's browser only)

| Where | What |
|---|---|
| `localStorage identicuz-demo:saved` | the saved page (the same shape as the server's `EditableCreation`) |
| `localStorage identicuz-demo:img:up-…` | uploaded photos (the studio's upload caps apply; a full quota shows a toast) |
| IndexedDB `imprint-drafts` | unsaved edits (the studio's own backup, offered back on return) |
| `localStorage imprint-folds` | which sections are open |

---

## 3. Keeping it in step with the studio

The port can drift from the real studio. When the studio changes something visible in Link Hub editing, the dock or the public page:

1. Diff each file listed in `SOURCE.md` against `qr/src` at the new commit.
2. Carry the changes over, keep the `// demo:` edits, and update the commit in `SOURCE.md`.
3. Run the demo end to end (see Verification).

Changes to the server functions, auth or the database don't need porting.

---

## 4. Open items

- [ ] Update `plans/landing.md`: D5, §6.1 and phase 5 still describe the `/embed/demo` iframe.
- [ ] **Studio URL:** `STUDIO_URL` falls back to `https://studio.staging.identicuz.com/`. Set `VITE_STUDIO_URL=https://studio.identicuz.com` at build time when production is live. Check no deploy setting still points at the old Netlify address.
- [ ] Run the **Musician** and **Freelancer** scripts end to end. Streamer and Café were run fully; Creator was stopped partway on purpose.
- [ ] Optional: a `/demo` page that reuses the live demo (planned in `landing.md`). A smaller demo pre-set per service page (e.g. Contact on `/digital-business-card`) needs contact pages ported first.
- [ ] Optional: "Make it yours" could carry the demo page into the real studio as a new draft. That needs a small import route in the studio (`?import=` or a postMessage handoff).
- **Known behaviour:** in a background tab the assistant pauses (browsers pause animation frames) and continues when the tab is visible again.

---

## Verification (done 2026-11-06)

- `tsc --noEmit` clean. ESLint shows warnings only (react-refresh notes inherited from the studio). `vite build` passes.
- **Bundle split:**
  - The home page loads no studio code.
  - The studio and assistant are in their own chunks.
  - The site CSS has no studio classes, and the demo CSS has no site classes.
  - `/embed/*` prerender to `noindex` shells.
- **In the browser:**
  - start → device choice → the studio in the MacBook and the iPhone
  - the streamer script fills the studio in step with its 18 tool cards
  - Save it → Open my page shows the bento grid (hero, large and half tiles with covers)
  - a link tap shows the toast and stays put
  - Mobile ⇄ Desktop keeps the same document
  - the café script on the iPhone leaves the landing page's scroll untouched
  - Stop works
  - the dock's Save → Actions → Open page → Back to studio works
  - Reset (modal: Escape keeps the page, confirm clears it and restarts)
  - a 375px screen gets the iPhone only
  - the nav never covers the demo at 1440×900, 1366×680 and 375×812
- **Not covered by tests:** there's no test runner in the website repo yet. The scripts and the bridge are only checked by hand in the browser.
