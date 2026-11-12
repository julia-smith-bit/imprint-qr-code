# Easier reordering, and a page photo that blends with the page

## Context

Two changes to features shipped on 15 Oct (commit e079173), after using them for real:

1. **Reordering Link Hub items is slow.** Today each item has only "Move up" and "Move down" (`move()` in `src/components/studio/link-fields.tsx`), so moving the 9th item to the top takes 8 taps.
   - **Wanted:** every card shows its position number. Changing the number moves the card there, and the picker shows what currently sits at each position.
   - **Also wanted:** drag and drop on desktop.
2. **The banner photo looks bolted on.** It renders as a rounded card inside the narrow page column (`PageHeading` in `src/components/public-page.tsx`, `aspect-[3/1] rounded-2xl`).
   - **Wanted:** full width, blending into the page with a smooth fade into the content below.
   - **Also wanted:** more control, including using the photo as the background of the whole page.

**Constraints:**
- Pages without a banner must look exactly as they do now.
- Every page must stay readable: the same server-enforced WCAG AA guarantee as the themes.
- No new dependencies.
- This changes an earlier decision. The styling plan allowed only a header banner, "no full-page photo backgrounds"; the user now wants that option, so `plans/page-styling.md` gets updated.

Approved 18 Oct 2026. **Implemented and deployed 18 Oct 2026** (commit efcfb90, Netlify deploy 6ad5265b); see "Implementation status" at the end.

---

## Part 1: Reordering

### Position picker (every screen size)
- **Where:** each item card in the Link Hub editor gets a position control in its header row, beside the highlight star.
- **What it is:** a native `<select>`, with the native picker on phones; keyboard and screen-reader friendly with no extra code.
- **What it shows:**
  - Closed, it reads the card's number: `3` (visually), with the accessible name "Position of Link 2: 3 of 9".
  - Open, it lists every position with what is there now: `1 · Link: Order online`, `2 · Header: Menu`, `3 · Text: Open daily…`, `4 · Link: Breakfast (this one)`. Long labels are cut at about 28 characters; empty items show their kind ("Link: (no label yet)").
- **Choosing a number** moves the card to that position; everything between shifts by one. This is the "insert at" model; a plain swap would surprise people.
- **After a move:**
  - Focus follows the moved card: its picker gets focus and scrolls into view.
  - A polite live region announces "Moved Link 2 to position 6."
  - Typed values never jump between cards, because rows keep their stable `key`s.
- **Move up / Move down** stay, for one-step nudges; they already work.

### Drag and drop (desktop only)
- **Library:** native HTML5 drag and drop, with no library.
- **When it's on:** only on a fine pointer at desktop width (`matchMedia("(pointer: fine) and (min-width: 1024px)")`). Phones and tablets never see the handle; they use the picker.
- **The handle:** a grip icon (`GripVertical`) on the card header is the only drag source.
  - The card is `draggable` only while the pointer is down on the grip, so text inputs stay selectable and scrollable.
- **Where a card lands:** while dragging, the insertion point comes from the pointer's position against each card's middle. A 2px line in the foreground color shows it, and the dragged card dims.
- **Dropping:**
  - Dropping calls the same move function as the picker.
  - Esc or dropping outside the list cancels (native behavior).
- **Keyboard:** nothing extra for drag; the picker is the keyboard path.

### Shared code
- **`src/lib/reorder.ts`** (new, pure): `moveItem(list, from, to)` returns a new array. Out-of-range or same index returns the list unchanged.
  - Also `positionOptions(rows, describe)` for the picker labels.
  - Unit-tested in `src/lib/reorder.test.ts`.
- **`src/components/studio/position-picker.tsx`** (new): the select plus the live-region announcement.
- **`src/components/studio/use-drag-reorder.ts`** (new): a hook returning per-row handlers, a `dropIndex` and `dragging`. It is a no-op when the media query doesn't match.
- **Where it's used:**
  - Link Hub items (`link-fields.tsx`)
  - Social profiles (`social-fields.tsx`; their order is the icon order on the page)
  - Contact extra links (`ExtraLinks` in `contact-fields.tsx`)

  One component, so all three behave the same.
- **Unchanged:** the data shape, saving and analytics. Order is already the array order in `items` and `socials`, and taps are counted by item id.

---

## Part 2: The page photo

### Three ways to show it (Style tab → "Page photo")
| Display | What it does | Readability rule |
|---|---|---|
| **Banner** (default) | Full width at the top of the page, edge to edge on phones and desktops. It fades into the page through a CSS `mask-image` gradient, so it blends with any theme color or pattern. The logo or photo sits on the faded lower edge; the title starts below the photo. | Text never sits on the photo (the same rule as today). |
| **Whole page** | The photo fills the page behind everything, staying put while the content scrolls. | A tint of the page's own background color covers the photo. Its strength is computed so that text and muted text pass 4.5:1 even over a pure-black or pure-white photo. Cards keep their theme surface. |
| **Framed** | Today's look: a rounded card inside the column. | As today. |

**Extra controls, shown only when they apply:**
- **Position:** Top, Center, Bottom (the existing `focus`), for Banner and Framed.
- **Height** (Banner): Short, Medium, Tall. These map to `clamp()` heights of about 30, 40 and 52 `svh`, with pixel floors and caps.
- **Fade** (Banner): Soft (a long fade) or Crisp (a short one).
- **Tint** (Whole page): Light or Strong. Light is the computed minimum; Strong adds about 0.15. A lower tint never goes below the minimum.
- **Blur** (Whole page): Off or Soft (an 8px blur on the photo layer), so busy photos don't fight the text.

### Data (theme JSON, still version 1, still ≤ 2 KB)
- **New shape:** `banner: { imageId, focus, display?: "banner" | "page" | "framed", height?: "short" | "medium" | "tall", fade?: "soft" | "crisp", tint?: "light" | "strong", blur?: boolean }`.
  - `sanitizeTheme` validates every new field against an allowed list.
  - Defaults (banner, medium, soft, light, no blur) are dropped on save, like other preset-equal settings.
- **Existing banners:** stored ones have no `display`, so they read as **Banner** (the new full-width look). The user asked for the blended look; a creator who preferred the old card can pick **Framed**.
- **New entitlement `pagePhoto`** (whole-page display) in `src/lib/entitlements.ts`. It is free now. A lapsed plan falls back to Banner, never a broken page.
- **Larger uploads:** full-width photos need more pixels. `BANNER_UPLOAD` goes from 1200 to 1920 px wide, `maxChars` 700,000, which stays under `IMAGE_BYTES_MAX` (600 KB) and the decode limit.
- **Saving:** the save path keeps working through `styleFields()` (`drafts.ts`) and `saveCreation` (`creations.functions.ts`).
  - Today the upload path rebuilds `theme.banner` as `{ imageId, focus }` only. Replace `bannerFocus` with a `bannerStyle` object, so the display settings survive uploads.
  - Older clients that send `bannerFocus` keep working.

### Readability math (`src/lib/theme.ts`)
- `resolveTheme` returns `photo: { display, scrim: number, … } | null`.
- For Whole page, `scrim` is the smallest alpha in [0.55, 0.96] such that, with `composite = mix(X, background, alpha)` for X in {black, white}:
  - text and muted text reach 4.5:1 on the composite
  - the accent reaches 3:1
- If even 0.96 fails (it can't with derived tokens, but be safe), the page uses 0.96 and the text re-runs `ensureContrast` against both composites.
- The composites are added to `grounds`, so the existing readability tests cover them.

### Rendering
- **One canvas for both:** a `PageCanvas` component in `public-page.tsx` draws the photo layer. Both `PublicPageShell` and the studio preview (`PagePreviewCard` in `page-preview.tsx`) use it, so the preview shows exactly what the page will.
- **The banner leaves the heading:**
  - `PageHeading` loses its `banner` prop.
  - The routes (`src/routes/l/$id.tsx`, `src/routes/c/$id.tsx`) pass the photo to the shell instead.
  - Framed still renders through the heading, keeping today's markup and overlap rules.
- **Banner:**
  - An `<img>` absolutely positioned at the top of the canvas, full width, `object-fit: cover`, `object-position` from the focus setting, and `fetchpriority="high"`.
  - The page column gets padding at the top equal to the photo height minus about 64px, so the logo or photo overlaps the faded edge.
  - Unframed logos ("No frame") don't overlap; they start below the photo.
- **Whole page:**
  - A layer at `position: fixed; inset: 0; z-index: -1` holds the photo (optionally blurred), plus a tint layer in the background color at the computed alpha. Fixed layers work on iOS, unlike `background-attachment: fixed`.
  - In the studio preview the layer is `sticky`, inside the scaled page, because fixed doesn't work in a scroll box.
- **CSS:** new rules in `styles.css` under `.page-theme`: the photo mask and heights, then the tint and blur layers. Values come from validated settings only (CSS variables set by `resolveTheme`).
- **Pages without a photo** render the same DOM as today, which the screenshot gate checks.

### Studio (`style-fields.tsx`, `BannerSection` → "Page photo")
- **Order:** upload, then a Display choice (Banner, Whole page, Framed), then only the controls that apply.
- **Preview:** a small live preview in the section is the real page preview in the Link tab (it already switches when Style opens).
- **Draft:** `drafts.ts`'s `BannerDraft` gains `display`, `height`, `fade`, `tint` and `blur`. `settleBanner` and `styleFromCreation` carry them through.

---

## Build order
1. `reorder.ts` and its tests, then `PositionPicker`. Wire it into Link Hub items, then socials and extra links.
2. The drag hook (desktop only), wired into the same three lists.
3. The theme schema, readability math and tests, plus the entitlement and upload size.
4. `PageCanvas` with the Banner, Whole page and Framed displays, used on the public pages and in the preview.
5. The Style tab controls, and the save path (`bannerStyle`).
6. Update `plans/page-styling.md`: note the photo-background change of decision and the implementation status.

---

## Verification
- **Unit tests:**
  - `reorder.test.ts`: moves in both directions, edges, the same index, out of range.
  - `theme.test.ts`:
    - every preset and backdrop with the Whole page photo passes the readability rules over black and white
    - 500 random palettes pass
    - new fields are sanitized; defaults drop
    - a lapsed `pagePhoto` falls back to Banner
- **Commands:** run `npm run typecheck`, all tests, and lint; lint must be no worse than the current 5 errors and 4 warnings.
- **Screenshot gate:** rerun the existing before/after script against pages without a photo; they must match the 15 Oct baseline.
- **Browser checks** (local dev server, Playwright on Edge):
  - Pick a new position for card 7 (it becomes 2, and the picker lists what is where). Drag a card on desktop; at phone width there is no grip, but the picker works. The order survives save, reload and reopening from My creations. Social icon order changes on the page.
  - **Banner:** full width at 390 px and 1440 px, a smooth fade into Paper, Ink and a pattern theme, and each height and position.
  - **Whole page:** readable on a white photo and a black photo in both tint settings, and with blur. Scrolling keeps the photo still.
  - **Framed** matches today's banner.
  - An older banner without `display` shows as Banner.
- **Deploy:** commit, push to `main` (auto-deploy), check production, then update the plan's status section.

---

## Implementation status (18 Oct 2026)

Everything in the build order is implemented, committed (efcfb90) and live on imprint-qr.netlify.app.

**Where it differs from the plan above:**
- **Whole page readability:**
  - The tint range is [0.4, 1], not [0.55, 0.96]. An opaque tint always passes, so the fallback re-run of `ensureContrast` isn't needed.
  - Text is pushed to 12:1 on the page and cards, and muted text uses the text color, so the tint can stay light (presets land at 0.49–0.76 Light, at most 0.91 Strong).
  - The accent isn't part of the photo check. Accent-colored elements sit on cards or on the page as non-text marks.
  - When the tint goes above 0.9 (a mid-tone page color), the Style tab says the photo is mostly covered and suggests a lighter or darker background.
- **Rendering:** there is no single `PageCanvas` component. `PagePhoto` (the photo layer) and `PhotoSpacer` (the room above the heading) in `public-page.tsx` are shared by the public shell and the studio preview. `PageHeading` keeps its `banner` prop, used only by Framed, so its markup is unchanged.
- **Preview heights:** banner heights in the preview follow a phone screen (`--page-vh: 8.44px`) rather than the studio window.
- **Saving:** `saveCreation` takes `bannerStyle` alongside the old `bannerFocus`, so older clients keep working.

**Verified:**
- Typecheck passes; 182 app tests (including the new `reorder.test.ts` and the page photo tests in `theme.test.ts`) and 48 script tests pass.
- Lint on `src` and `scripts` has the same 5 errors and 4 warnings as before.
- **Screenshot gate:** public pages without a photo are pixel-identical to the 15 Oct (phase E) screenshots. The studio preview differs only in the page address.
- **Browser checks** (Playwright on Edge, local dev server):
  - The picker moves card 7 to position 2. Its options read "1 · Link: Order online" … "7 · Link: Catering (this one)". Focus follows the card, and "Moved link “Catering” to position 2." is announced.
  - Drag on desktop moves cards (7 cards, last to position 5). At 390 px there are no grips, and all pickers remain.
  - The order shows on the public page and survives reopening with `?edit=`. Moving a social profile changes the icon order.
  - **Banner:** edge to edge at 390 and 1440 px with a smooth fade, the logo on the faded edge. Short, Medium, Tall, Crisp and Bottom all apply.
  - **Whole page:** the layer is fixed and stays put while scrolling. Readable on white, black and scene photos. The tint is 0.54 Light and 0.69 Strong on Paper. Blur applies.
  - **Framed** renders the old card in the column.
  - The Style tab shows only the controls for the chosen display.

**Production check:** the studio shows the position pickers and drag grips, the Style tab has the Page photo section, and the page photo CSS is served. No errors in the console.

**Not verified yet:**
- Banner fade on Ink and pattern themes (only Paper was checked in the browser; unit tests cover all presets).
- A contact page with each display (it uses the same shell).
- Real touch devices and Safari, including the fixed photo layer on iOS.

**Unrelated, found along the way:** `node --test scripts/` (the first half of `npm test`) fails on Node 24.11, which no longer accepts a directory argument. `node --test "scripts/*.test.mjs"` runs all 48 tests.

---

## Fix: banner cropping and resizing (18 Oct 2026, after release)

**Reported:** on a phone (Chrome on iPhone) the banner showed only part of the photo, showed more while pulling down, and cropped again on release. On desktop the photo looked cut in half.

**Cause:**
- **Phone:** the height was `clamp(220px, 40svh, 420px)`. Chrome on iPhone appears to report `svh` as a live value, so the frame and the spacer under it resized as the browser bars moved. With `object-fit: cover` and a centered focus, each size cropped the top and bottom differently. (Measured from the recording: the photo's scale stayed the same while the frame's top moved.)
- **Desktop:** a 1440 × 360 frame (4:1) shows only the middle third of a 4:3 photo, and the Soft fade hides the lower part of that.
- **Missed in testing:** desktop test browsers have fixed viewports; the test photo had no detail near the top; the studio preview only showed phone size.

**Fix (commit 94eced8, Netlify deploy 6ad53768, live 18 Oct 2026):**
- **Heights from the width only:** `photoHeight()` in `src/lib/theme.ts`, `clamp(min, min(share × width, width ÷ ratio), max)` through `--page-vw` (1% of the page's width; the preview sets its own). Short / Medium / Tall: 50 / 75 / 100% of the width, floors 180 / 220 / 280px, caps 320 / 480 / 640px.
- **Photo ratio stored:** `banner.ratio` (0.2–8), measured from the upload. The frame is never taller than the photo at full width, so on a phone a 4:3 photo shows whole (390 × 292.5). Older banners without a ratio keep the share-of-width height; the studio measures the photo and saves the ratio with the next change.
- **Focus is a percentage (0–100):** a Position slider replaces Top / Center / Bottom. Stored words still load (top 0, center 50, bottom 100), and older studios sending `bannerFocus` words still work.
- **Crop guide:** the Style tab shows the whole photo with the band a wide screen keeps (bright) and a phone's (dashed, only when a phone crops), following the slider. For Framed it shows the frame's band.
- **Preview size switch:** Phone / Desktop under the live preview; Desktop draws the page at 1280px with the column centered as on the public page.

**Verified locally:**
- Typecheck; 185 app tests (new: focus words and range, ratio limits, heights never use viewport-height units, pixel heights) and 48 script tests pass; lint unchanged (5 errors, 4 warnings).
- Browser (Edge): on a 390px phone the banner is 292.5px (the whole 4:3 photo) and stays 292.5px when the window height changes to 680 and 900; on 1440px it is 480px; the slider at Top moves the visible band to the photo's top (`object-position: 50% 0%`); focus and ratio survive reopening; the desktop preview renders at 1280px.
- Screenshot gate: public pages without a photo are identical to the 15 Oct screenshots; the studio preview card is 56px taller (the size switch).

**Production check:** the live studio shows the Position slider, the crop guide caption and the Phone / Desktop switch; the banner height resolves from the width only (no viewport-height units); no console errors.

**Not verified yet:** real iPhone (Chrome and Safari).
