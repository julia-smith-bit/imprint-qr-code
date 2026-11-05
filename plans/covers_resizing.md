# Bento link cards, visible areas for every image, and "Find again" for covers

## Context
- Creators asked for three things on Link Hub (`/l/…`) and contact (`/c/…`) pages:
  - a **Bento grid** as a third way to show links;
  - control over **which part of an image shows** (page photo, logo, covers, contact portrait), so a cover is never cut off by its card;
  - a way to **look up a link's cover again**, limited to 5 lookups in 5 minutes.
- **Decided 2026-11-04:**
  - **Contact pages:** offer *List* and *Bento* (cover cards don't suit phone and email rows).
  - **Contact visuals in Bento:** covers found automatically for the website and extra links, the portrait as a big "Save contact" tile, icon tiles for call/email, and a drawn map for the address (nothing loads from a map service).
  - **Visible area:** the creator picks an area; every frame shows that area **whole**. Where the frame has another shape it shows more of the photo around it; where the photo runs out, a soft blurred copy fills the edge. **The page banner is the exception:** it spans the window, so the photo always fills it. The area shows whole wherever the screen's shape allows; on a screen much wider than the area (the banner stops growing taller at 320/480/640px) the area's top and bottom are trimmed instead of the photo shrinking between blurred bands (`cover` in `fitArea` and `CroppedImage`, `.page-crop-frame[data-cover]`). The editor's wide-screen guide is a 1920px window, the widest common one.
  - **Resizing:** from all four sides and all four corners. The sliders for the page photo (position across/down, visible area) are removed; the keyboard works on the box itself.
  - **Visitors** of a Link Hub get a third "Bento view" button beside List and Cover view.
- **Nothing changes for existing pages:** an image without a chosen area renders exactly as before (same classes, `object-cover`, same position).

## 1. Bento grid

### Layout and storage
- `PageLayout` is `"simple" | "visual" | "bento"` (`src/lib/creations.ts`). Contact pages are limited to `simple`/`bento` by `layoutFor(kind, value)`, used when saving and reading.
- Migration `0017_bento_layout.sql` widens the `creations.layout` check constraint. It must run before this code serves pages; an older version still serving reads `bento` as `simple`.
- Contact drafts now carry `layout` and send it on save (the column already existed).

### The packer (`src/lib/bento.ts`, tested in `bento.test.ts`)
- `packBento(items)` places tiles on a 4-column grid of square cells, **in the creator's order and with no holes**:

| Tile | Size | Used for |
|---|---|---|
| `hero` | 4 × 2 | highlighted links, the contact address |
| `large` | 2 × 2 | links with a picture |
| `half` | 2 × 1 | short tiles |
| `wide` | 4 × 2 | a single link with a picture left over |
| `full` | 4 × 1 | a single plain link left over |

- Links are placed in groups of three: one square beside two short tiles. The square swaps sides from group to group, and goes to the tile that has a picture when only the other end has one.
- Headers and text blocks split the links into separate grids, as on the page.

### Rendering (`src/components/public-page.tsx`, `src/styles.css`)
- `BentoGrid` uses a size container so a cell is exactly a quarter of the column (`.page-bento`); older browsers get a fixed `6rem` row.
- Tiles use the existing card styles (filled, outline, raised, plain), corners, shadows and the theme's title font. Labels on photos sit on a chip in the page's own background color, so they stay readable on every card style and theme.
- On narrow phones the thumbnail of a short tile narrows (`max-w-[38%]`) and labels hyphenate instead of breaking mid-word; phone numbers and emails may take two lines.
- **Contact Bento** (`ContactBento`): Save contact (portrait, or the accent color with an icon), call and email icon tiles, website cover, address on `MapPattern`, extra-link covers. The full-width Save button is replaced by the tile; profiles stay below.
- **Visitor switch:** a third "Bento view" button; the choice is remembered per page (`routes/l/$id.tsx` uses `isPageLayout`).

### Contact covers
- `ContactLink` gains `imageId` / `previewFor`; `ContactData` gains `websiteImageId` / `websitePreviewFor`.
- A cover is kept only while the address it was found for stays (`cleanCover`).
- The save handler fetches missing covers **only when the layout is Bento**, so List saves stay as fast as before.

## 2. Visible areas for every image

### The model (`src/lib/crop.ts`, tested in `crop.test.ts`)
- `ImageCrop = { x, y, w, h }`, shares of the image (0–1), always inside it and at least 5% each way. Stored with the image's `ratio` (width / height), which drawing it needs.
- `fitArea(frameAspect, ratio, crop)`: what a frame shows. The area fits whole and centred; the view slides to show real photo where it can, and centres when the photo runs out.
- `coverArea(frameAspect, ratio, focusX, focusY)`: what `object-cover` showed before. The editor starts from it, so opening the editor changes nothing until the box moves.
- `moveCrop`, `resizeCrop(edge, dx, dy)` (corners pull two sides, edges one), `growCrop` (keyboard), `sanitizeCrop`, `sanitizeRatio`.

### Where areas are stored (all optional; defaults are left out)

| Image | Field |
|---|---|
| Page photo | `BannerSettings.crop` (theme; `focus` stays for pages without an area and for Whole page) |
| Logo | `ThemeSettings.logoCrop = { ratio, crop }` (kept when the theme preset changes) |
| Link Hub cover | `LinkItem.crop` / `ratio` |
| Contact covers | `ContactLink.crop` / `ratio`, `ContactData.websiteCrop` / `websiteRatio` |
| Contact portrait | `ContactData.photoCrop` / `photoRatio` |

- Every field is re-checked on save and on read; an area without a ratio is dropped.
- When the server fetches a new automatic cover for a changed address, the old area is dropped.

### Drawing it (`src/components/cropped-image.tsx`, `.page-crop` in `src/styles.css`)
- `CroppedImage` with **no area** renders the same `<img>` as before.
- **With an area**, the frame becomes a size container and the image is placed in pure CSS from `--w --h --cx --cy --r` with `min()` / `clamp()` and container units. This matches `fitArea`. A blurred copy underneath fills where the photo runs out.
- Older browsers without container units fall back to `object-cover` centred on the area.
- **Logos** take the area's own shape (`exactAreaStyle`, `LogoImage`), at the logo's usual size (6rem tall, 7rem on wider screens, at most 16rem wide); in the circle frame it is fitted inside the circle.
- Used for the banner, the framed photo, cover cards, highlighted links, Bento tiles, the logo and the portrait.

### The editor (`src/components/studio/crop-editor.tsx`)
- The whole image with a bright box: the part that always shows in full. **8 handles** (4 corners, 4 edges) with ≥44px touch areas inside the box; drag the box to move it.
- Dashed outlines show what each frame shows around the area:
  - page photo: a wide screen and a phone (or the frame above the title);
  - link cover: the card or tile in the current layout (`coverFrameAspect` in `bento.ts`);
  - contact cover: a square tile;
  - portrait: the circle.
- **Keyboard:** the box is focusable; arrows move it, Alt+arrows resize it (Shift for bigger steps). Changes are announced to screen readers.
- **Reset area** returns to the usual look.
- Opened from **"Adjust visible area"** under the logo, the portrait, each link cover and each contact cover; always shown for the page photo (Banner and Framed).
- Choosing a new image resets its area.

## 3. "Find again" for covers

- `findCover({ url })` (`src/lib/creations.functions.ts`): looks up the address's preview image right away and returns it as a data URL.
  - Requires a signed-in account; signed-out drafts keep the old behaviour (the cover is found on save).
  - Limited per account by `DB_LIMITS.coverFind` (`src/lib/rate-limit.ts`): **5 lookups in 5 minutes**, found or not. Covers found while saving don't count.
  - Over the limit: "You can look for covers 5 times in 5 minutes. Try again in a few minutes."
- `useFindCover()` (`src/components/studio/find-cover.ts`) shrinks the image exactly like an upload (`readImageFile` with `COVER_UPLOAD`), so the preview updates before saving.
- **Saving a found cover:**
  - Link Hub: `coverFound` marks which uploads came from Find again. The server keeps them `imageSource: "auto"` with `previewFor` set, so the cover stays "found automatically" and a later address change fetches again.
  - Contact pages: `contactCoverUploads` (keyed by `"website"` or the link's id) are stored and joined to the page's images.
- **UI:** "Find again" (or "Find automatically" for an own upload) beside Upload cover, with "Looking for a cover…" while it works.

## Files
- **New:** `src/lib/bento.ts`, `src/lib/crop.ts` (+ tests), `src/components/cropped-image.tsx`, `src/components/studio/crop-editor.tsx`, `src/components/studio/find-cover.ts`, `netlify/database/migrations/0017_bento_layout.sql`.
- **Changed:** `src/lib/creations.ts`, `creations.functions.ts`, `theme.ts`, `contact-page.ts`, `link-hub.ts`, `page-preview.ts`, `rate-limit.ts`; `src/components/public-page.tsx`, `page-theme-context.ts`; studio `style-fields.tsx`, `link-fields.tsx`, `contact-fields.tsx`, `image-drop.tsx`, `drafts.ts`, `page-preview.tsx`, `qr-generator.tsx`; `src/styles.css`; routes `l/$id.tsx`, `c/$id.tsx`.

## Compatibility
- Pages saved before this change look the same: no area means the old rendering.
- Device backups from older studios still open (`upgradeLinksDraft`, `upgradeContactDraft` fill in new fields and drop the never-shipped `focusX` / `zoom`).
- The theme JSON stays well under its 2 KB cap (about 70 characters per area).

## Verification
- **Unit tests:** 298 pass (`npm test` list, plus the new `bento.test.ts` and `crop.test.ts`); `tsc` clean.
- **Dev server checks:**
  - Bento on Link Hubs and contact pages at 375px and desktop, with filled, plain and dark themes and a highlighted link;
  - the visitor switch is remembered;
  - edge and corner resizing, keyboard moves, and the live preview while dragging;
  - a wide area in a 3:4 card shows whole with blurred fill;
  - logo, portrait and page photo editors; the saved page renders the area;
  - Find again: 5 lookups, then the limit message; after saving, "Cover found automatically".
- **Not run in the browser:** Find again on a contact cover followed by a save (the account had used its 5 lookups). It follows the same path as the tested Link Hub flow.
