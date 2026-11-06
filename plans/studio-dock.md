# Studio: a floating dock, foldable sections, and icon choices

## Context

The studio editor is cluttered: everything stacks in one long column.
- **Tabs:** Content / Style / QR code are a small pill tab at the top (`Segmented` in `src/components/qr-generator.tsx`).
- **Page buttons:** Open page, Analytics, Start new page and My creations sit in a button row inside `PageStatus` (`src/components/studio/page-status.tsx`).
- **Long lists:** every link, header, social profile and extra link is always fully open, so reaching Social profiles means scrolling past every link card.
- **Choices:** about 14 pill controls across Style, socials and the preview show only text.

**Goal:** the same design (colors, fonts, radii, `optionClass` look, `pressable`) arranged so the editor is calm and quick to move around in.
- A **floating dock** with Content, Style, QR code and Actions, each a big icon with a visible label.
- **Foldable sections and cards** everywhere.
- **Icon + label tiles** for every studio choice.
- Everything fully responsive, readable and WCAG 2.2 AA (keyboard, screen reader, touch, reduced motion).

**Out of scope:**
- the Payload picker
- the page header ("QR studio", "My creations")
- the Analytics drawer (`stats-view.tsx` keeps `Segmented`)
- public pages

**Decisions made with the user:**
- Phones get a full-width bottom bar.
- Add the `motion` library so the springs match the references.
- Icon tiles replace all studio pill choices, including the preview switches.
- Sections fold in every tab, and individual cards fold too.

**My view on folding (the user asked):**
- **Sections:** yes, everywhere.
- **Cards:** yes for multi-field cards: Link Hub items, social profiles, Contact extra links.
- **Phone and email rows:** no. They are already one line, so a fold would only add a click.
- **Collapse all / Expand all:** each card list gets one, because folding cards one at a time is slow with 15 links.
- **Problems stay visible:** a folded card or section always shows any problem ("Needs an address"), so folding never hides one.

When approved, save this plan as `plans/studio-dock.md` (uncommitted, like the other plans).

---

## 1. Dependency: motion
- **Install:** `npm i motion`, pinned to an exact version at least two weeks old (recorded in package-lock).
- **Smaller bundle:** use `LazyMotion` with `domAnimation` and the `m.*` components (about 15 KB instead of 34 KB).
- **New file `src/components/studio/motion-provider.tsx`:** `LazyMotion` + `MotionConfig reducedMotion="user"`, wrapping `QrGenerator`'s return. Motion loads only on the studio route.
- **Check:** the build output must show no `motion` in the `/l` and `/c` chunks.

## 2. The floating dock (`src/components/studio/studio-dock.tsx`, new)

**Structure and semantics:**
- `<nav aria-label="Studio">` containing:
  - `<div role="tablist" aria-label="Edit">` with three `role="tab"` buttons:
    - Content (`PenLine`)
    - Style (`Palette`)
    - QR code (`QrCode`)
  - a 1px divider
  - the **Actions** trigger (`CircleEllipsis`, label "Actions"), a Radix Popover trigger (outside the tablist, since it isn't a tab).
- **Tab keyboard pattern (APG tabs):**
  - The tabs use a roving `tabIndex`.
  - ←/→, Home and End move between tabs and activate them (automatic activation, as today).
  - Each tab has `aria-selected` and `aria-controls` pointing to the panel.
- **The panel:** in `qr-generator.tsx`, the tab content is wrapped in `<div role="tabpanel" id aria-labelledby tabIndex={-1}>`.
- **Each item:**
  - an icon at `size-6` and a visible label underneath (`text-xs font-medium`)
  - at least 56×56 px (44 px minimum on phones)
  - **Selected:** `bg-foreground text-background` (the current selected-pill look; 17:1 contrast).
  - **Unselected:** `text-muted-foreground`, turning to foreground on hover (#6f6a62 on card: 5.0:1).
  - **Focus:** `focus-visible:ring-2 ring-ring`.
- **Surface:** `bg-card/95 backdrop-blur shadow-border-hover rounded-2xl`.

**Placement:**
- **Phones (< 640 px):**
  - A full-width bar fixed to the bottom, with four equal columns and `padding-bottom: env(safe-area-inset-bottom)`.
  - No magnify, since touch has no hover.
  - **Hidden while a text field has focus** on a coarse pointer (focusin/focusout plus `visualViewport` resize), so it never covers the field being typed in. It slides out of the way, or just disappears under reduced motion.
- **640 px and up:**
  - A floating pill 24 px above the bottom.
  - From 1024 px it is centered under the form column. A fixed wrapper copies the `.studio-grid` columns (`max-w-5xl`, same template) with `pointer-events-none`, and the dock sits in the form area with `pointer-events-auto`, so it never covers the sticky preview.
- **Magnify (Aceternity pattern):** on a fine pointer only, `useMotionValue(mouseX)` → distance → `useSpring` grows the hovered icon box from 48 to 64 px. Labels stay readable. Off under reduced motion.
- **Where it shows:** only for pages (Link Hub, Contact). Plain text codes keep today's layout, which has no tabs.

**Room for the dock:**
- The studio shell gets bottom padding equal to the dock's height plus 24 px.
- `scroll-padding-bottom` is set on `html` while the studio is open, so a field reached with Tab never lands under the dock.

**Switching tabs:** if the panel's top is above the viewport, scroll it into view (smoothly, or instantly under reduced motion). Focus stays on the tab, per APG. The existing preview coupling stays: Style → page preview, QR code → mark.

## 3. Actions popover (`src/components/ui/popover.tsx`, new; Animate UI pattern)

**The component:**
- Radix Popover (already installed) with `forceMount` + `AnimatePresence` + `m.div`.
- **Animation:** scale 0.5 → 1 and opacity, with a spring, from `--radix-popover-content-transform-origin`. Under reduced motion it only fades.
- **Placement:** `side="top"`, `sideOffset={12}`, `collisionPadding={16}`, width `min(20rem, 100vw - 2rem)`. It always opens above the dock.

**Content:**
- **Header:** "Page actions", plus the save status line ("Saving…" / "Saved").
- **Items:** a list of 48 px rows, each with an icon, a label and a one-line hint.

| Action | Hint | Notes |
|---|---|---|
| Open page | "Opens in a new tab" | The hint is also announced. |
| Analytics | "Scans and taps for this page" | Opens `/library?stats=id`. |
| Start new page | "Clear the editor for a new page" | Runs the existing `startNewPage`. |
| My creations | "All your pages" | |

- **Before the first save:** Open page and Analytics stay listed but disabled (`aria-disabled`, with the hint "Save the page first"). Today they are hidden.

**Behavior:**
- On open, focus moves to the first enabled item.
- Arrow keys move between items; Esc or clicking outside closes it, and focus returns to the trigger (Radix).
- Choosing an item closes the popover.

**What changes in `PageStatus`:**
- It loses its button row; the actions live only in the dock.
- It keeps the status text, the note, the error, the local-only warning and the privacy line.
- Its `pageId` / `onNewPage` props move to the dock.

## 4. Icon + label choice tiles (`src/components/studio/choice-tiles.tsx`, new)

**The component:** `ChoiceTiles<T>({ legend, value, options: {value, label, icon}[], onChange, size: "md" | "sm", hint? })`.
- **Markup:** a `fieldset` with a visible `legend` (replacing today's separate `<p>` label plus `aria-label`), holding native `<input type="radio" class="sr-only">` inside `<label>`s. This is the same proven pattern as the Font and Link-card tiles, and it gives arrow-key navigation for free.
- **Look:** `optionClass` (moved from `style-fields.tsx` into this file and exported).
  - **md:** icon `size-6` over the label, at least 64 px tall.
  - **sm:** icon `size-5`, at least 52 px tall, for the preview switches.
- **Focus:** a visible ring via `has-[:focus-visible]:ring-2 ring-ring`. This also fixes the missing focus indicator on these sr-only radios.
- **Columns:** `grid-cols-[repeat(auto-fit,minmax(4.5rem,1fr))]`, so 2–4 tiles fit on a 320 px phone without horizontal scrolling. Labels wrap; nothing is truncated.

**Icons:**
- **Where lucide already says it:** `AlignCenter`, `AlignLeft`, `Circle`, `PanelTop`, `PanelBottom`, `Smartphone`, `Monitor`, `QrCode`, `Globe`.
- **Where lucide can't show the difference:** small inline SVG glyphs in a new `src/components/studio/studio-glyphs.tsx`. They are 24×24, `currentColor`, with a 1.5 stroke like lucide, and `aria-hidden`.

| Control | Options | Icon |
|---|---|---|
| Corners | Sharp / Soft / Round | A square at each radius |
| Cards | Filled / Outline / Raised / Plain | A mini card in each style |
| Alignment | Center / Left | lucide |
| Logo frame | Card / Circle / No frame | A glyph / lucide / a glyph |
| Photo display | Banner / Whole page / Framed | A page outline with the photo area filled |
| Banner height | Short / Medium / Tall | A page with a band of that height |
| Fade | Soft / Crisp | A band with a long or short fade |
| Tint | Light / Strong | A photo square under a light or heavy veil |
| Blur | Off / Soft | A sharp or blurred dot |
| Social icons | Under the bio / At the bottom | `PanelTop` / `PanelBottom` |
| Preview (sm) | QR / Page | `QrCode` / `Globe`. "Link" becomes "Page", the clearer word. |
| Preview size (sm) | Phone / Desktop | `Smartphone` / `Monitor` |

**Also converted, for one look:**
- Link cards (Simple / Visual): its hint line moves under the label.

**Left as they are:**
- the Theme, Font and color-preset tiles, which are already visual
- the Error-correction tiles, which are already label + hint

## 5. Foldable sections and cards

### `FoldSection` (`src/components/studio/fold-section.tsx`, new)
- **Header:** `<section>` with `<h2><button aria-expanded aria-controls>` (the APG accordion pattern), followed by the region.
  - The button spans the full width and is at least 48 px tall.
  - It shows the title, a chevron that rotates, and a muted one-line **summary**. The summary is always visible, and is also the button's `aria-describedby`.
  - A problem in the summary uses `text-destructive` with an icon, never color alone.
- **Animation and state:**
  - Radix Collapsible + `m.div`, animating `height: auto` (reduced motion: instant).
  - The content stays mounted but `inert` when closed, so typed values, image previews and focus targets survive.
- **Persistence:** each section starts open and remembers open/closed per browser in `localStorage` (`imprint-fold:<scope>:<id>`, wrapped in try/catch; it renders correctly without storage).
- **Focus safety:** if focus is inside when a section closes, it moves to the header button.

### Sections per tab
- **Link Hub, Content:**
  - Page details (logo, title, bio). Summary: the title, or "No title yet".
  - Links (items + Add buttons). Summary: "7 links · 2 headers · 1 text", plus "1 needs an address" when relevant.
  - Social profiles. Summary: platform names, or "None yet".
- **Contact, Content:** each section keeps the existing two-column grid inside.
  - Photo & logo
  - About (name, job, org, pronouns, website)
  - Phones & emails
  - Address & note
  - Extra links
  - Social profiles
- **Style:** the existing `Section` becomes foldable. Its sections and their summaries:

| Section | Summary |
|---|---|
| Theme | "Paper, customized" |
| Colors | 4 tiny swatches + "Adjusted for readability" when relevant |
| Font | The pair's name |
| Shape | "Soft corners · Filled cards" |
| Backdrop | "Grain" |
| Header | "Centered · Card frame" |
| Page photo | "Banner, medium", or "No photo" |
| Link cards | "Visual" |
- **QR code:**
  - Colors (summary: two swatches + "Ink on white")
  - Size ("1024 px")
  - Error correction ("Level M")

### Foldable cards (`ItemFold` header, used by link items, social rows and extra links)
- **The toggle:** the card's name area becomes `<button aria-expanded aria-controls>`.
  - **Folded:** the card is one row: grip, name, summary (for example "Breakfast menu · example.com", "Instagram · @bakery", or "Header: Menu"), and any problem badge.
  - **Folded on phones:** the summary wraps to a second line.
  - **Always visible:** the position picker, star, ↑/↓ and Remove stay in the header, so folded cards can still be reordered.
- **Lists:** each list gets a "Collapse all / Expand all" text button, which reports its state with `aria-pressed`.
- **State:** fold state is kept in memory by row `key` and never saved.
- **Defaults:**
  - New pages: cards start open.
  - Pages opened from My creations: cards start folded, sections open.
  - A newly added card opens and focuses its first field.
- **Focus safety:** folding a card that holds focus moves focus to its toggle. Moves (picker or drag) keep the existing focus-follow and live announcement.

### Summaries and problems (`src/lib/studio-summary.ts`, new, pure, unit-tested)
- **Functions:** `itemSummary(row)`, `itemProblem(row)` (uses `normalizeLinkUrl` and `parseSocialInput`), `listSummary(rows)`, and `hostOf(url)`.
- **Reuse:** these reuse the existing describe/`shortLabel` helpers from `src/lib/reorder.ts`, so the picker and the summaries name items the same way.

## 6. Wiring (`src/components/qr-generator.tsx`)
- **Remove:** the "Edit" `Segmented` and the `FORM_TABS` pill.
- **Add:** the tabpanel wrapper and `<StudioDock>` with `formTab` / `chooseFormTab`, `pageUrl`, `pageId`, `startNewPage` and the sync status.
- **Preview switches:** QR / Page uses `ChoiceTiles size="sm"`. In `page-preview.tsx`, Phone / Desktop does too.
- **QR settings:** split into the three `FoldSection`s.
- **Unchanged:** the order of blocks above the content (load error, passcode callout, welcome back, status, templates).

---

## Build order
1. **Foundations:**
   - motion + provider
   - `optionClass` moved and `ChoiceTiles` + glyphs
   - `studio-summary.ts` + tests
2. **Dock + popover:** dock, popover, tabpanel wiring, and `PageStatus` cleanup.
3. **Choice tiles:** replace every studio `Segmented` (style-fields ×9, social-fields, page-preview, qr-generator preview).
4. **Folding:**
   - `FoldSection`, then the sections in all three tabs
   - `ItemFold` in link-fields, social-fields and contact-fields (ExtraLinks), with Collapse all
5. **Finish:** spacing and safe-area work, reduced-motion pass, and the hidden-on-keyboard behavior.
6. **Record:** save the plan as `plans/studio-dock.md` with a status section.

---

## Verification
- **Unit tests:**
  - `src/lib/studio-summary.test.ts` (summaries, problems, hosts, empty rows), added to `npm test`.
  - Run with `node --test "scripts/*.test.mjs"` plus the strip-types list. The `scripts/` dir form fails on Node 24.11; that predates this work.
- **Commands:** `npm run typecheck`, and lint on `src scripts`, no worse than the 5 errors and 4 warnings baseline.
- **Playwright on Edge** (dev server on 8090, a scratchpad script; `x-forwarded-for` set):
  - **Widths 320, 360, 390, 768, 1024 and 1440:**
    - no horizontal scroll (`scrollWidth ≤ innerWidth`)
    - the dock is visible and doesn't cover the last field when scrolled to the bottom
    - the popover's bottom edge is at or above the dock's top
    - screenshots of each tab, the dock and the open popover
  - **Keyboard:**
    - Tab reaches the dock; →/←/Home/End switch tabs (`aria-selected`, the panel changes, the preview follows)
    - Enter on Actions opens the popover with focus on its first item; Esc closes it and focus returns to the trigger
    - every action works (Open page is a new tab; Analytics goes to `/library?stats=`)
  - **Touch emulation** (390 px, `hasTouch`): the dock hides while a field has focus and comes back on blur; no magnify.
  - **Reduced motion:** no magnify transform, and the popover and folds appear instantly.
  - **Folding:**
    - Links folds to its summary; Collapse all turns every card into one row; reordering a folded card through the picker works and announces the move
    - an empty address shows "Needs an address" while folded
    - a newly added link opens and gets focus
    - after a reload, a section's open/closed state is remembered
  - **Choices:** every tile changes the setting (the preview updates and saves) and shows a focus ring.
  - **Accessibility tree:** `ariaSnapshot` of the dock, popover and a fold, to check roles, names and states.
- **Build:** `vite build`, then confirm the public `/l` and `/c` chunks don't include motion, and that public pages are unchanged (rerun the no-photo screenshot gate).
- **Ship:** commit and push to `main` only when the user asks, then check the Netlify deploy and production as before.

---

## Status (18 Oct 2026): shipped. Commit 8827f51, Netlify deploy 6ad5930c, live
- **Built:**
  - `motion@13.5.1` (pinned, 16 days old)
  - `StudioDock` + Actions popover
  - `ChoiceTiles` + glyphs
  - `FoldSection` / `CardFold` with `fold-store.ts`
  - `studio-summary.ts` (+14 tests)
- **Small deviations from the plan:**
  - Folding uses a plain disclosure button + motion height (no Radix Collapsible).
  - Shared helpers live in `.ts` files (`option-styles`, `fold-store`, `studio-tabs`) so lint stays at baseline.
- **Verified on Edge, local dev:**
  - keyboard tabs (←/→/Home/End)
  - popover above the dock, first focus on Open page, Esc returns focus to Actions
  - folded cards show summaries and problems; reordering a folded card works; new rows focus their first field
  - reopened pages start with cards folded; section folds are remembered; Start new page works
  - no sideways scroll at 320/360/390/768/1024; the dock never covers the last field
  - the dock hides while typing on touch; no magnify under reduced motion
  - no console errors
- **Commands:** typecheck clean; tests 48 + 199 pass; lint at baseline (5 errors, 4 warnings, all older).
- **Build:** motion is only in the studio chunk (`routes-*`); `/l` and `/c` don't load it.
- **Production check (anonymous, nothing saved):** dock tabs, keyboard, Actions popover above the dock, phone bar with no sideways scroll, hides while typing; no console errors.

## Follow-up fixes (19 Oct 2026), from testing on a real iPhone: shipped. Commit 901b7fe, Netlify deploy 6ad59b6d, live

**1. Gap on the right on phones, and the page zoomed out (Content tab, sections open)**
- **Cause:** the phone grid had one implicit `auto` column, and grid items default to `min-width: auto`.
  - Folded-card summaries (`truncate`) report their full text as their minimum width, so the form's minimum was 355 px against 358 px available.
  - On iOS, or with longer labels, the column grew past the screen and Safari and Chrome zoomed out to fit.
- **Fix:**
  - `.studio-grid` uses `minmax(0, 1fr)` and `min-width: 0` on its items.
  - Summaries use `contain: inline-size`.
  - Card controls wrap.
  - `.studio-shell` has `overflow-x: clip` as a safety net.
- **Result:** the form's minimum width is now 195 px.

**2. Phone dock stuck to the bottom**
- It now floats 12 px from the sides and bottom, rounded like on desktop.

**3. iOS zooming in when a field is tapped**
- Studio fields are 16 px on iOS only (`@supports (-webkit-touch-callout: none)`).

**4. Desktop dock motion**
- **Container stretching:** the dock has a fixed height of 4.5rem. Icons sit in bubbles that rise out of it (40 → 56 px, Aceternity springs), so the container no longer grows.
- **Popover sliding:** the popover is anchored to the dock (Radix Anchor `virtualRef`), and the magnify effect pauses while it's open. It no longer slides while you hover the actions.
- **Production check:** no sideways overflow at 320/375/390 (WebKit); the phone dock floats 12 px from the edges; the desktop dock stays 72 px tall while icons rise; the popover holds still; no errors.
