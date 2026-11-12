# Page styling and content features for Link Hubs and contact pages

## Context

Link Hubs (`/l/<id>`) and contact pages (`/c/<id>`) all look the same today. They use Imprint's own warm-paper look, and the only choices are a logo, link covers and List/Cover view. Creators want pages that feel like their own brand, and more ways to arrange content. At the same time, every page has to stay recognisably an Imprint page: readable, accessible, safe, and built from Imprint's design language.

This plan covers:
- a full styling system: themes, a customizer, fonts, a readability guard and a header banner
- a first batch of content features: section headers, text blocks, a highlighted link, a social icons row, and a richer contact page with a photo
- templates that combine the two

**Decisions already made:**
- Everything is free at launch, but every option passes through **one entitlement check**, so paid plans can be added later without rebuilding anything.
- "Powered by Imprint" is **removable on a future paid plan**. Until then it is always shown, in the page's own colors.
- Photos are limited to a **header banner**. There are no full-page photo backgrounds. *(Changed 18 Oct 2026: the page photo can now also fill the whole page, under a computed tint. See `plans/reorder-and-photo.md`.)*

Approved 14 Oct 2026. **Phases A–E implemented and deployed 15 Oct 2026** (commit e079173, Netlify deploy 6ad05a70); see "Implementation status" at the end.

---

## 1. What exists today (checked in the code)

- **Tokens:** `src/styles.css` defines Imprint's tokens in Tailwind v4 `@theme`: paper `#f3efe8`, ink `#1a1814`, card `#faf8f4`, muted text, `well`, radius scale, `shadow-border`, Instrument Serif as the display font and IBM Plex Sans as the body font.
- **Components:** the public components in `src/components/public-page.tsx` (`PageHeading`, `LogoCard`, `MonogramCard`, `LinkListView`, `CoverCard`, `ContactDetails`, `PoweredBy`) only use token utilities such as `bg-card`, `text-foreground`, `text-muted-foreground`, `bg-well`, `rounded-lg` and `font-display`.
- **CSS variables (checked in the built CSS):**
  - Colors, radii and fonts compile to `var(--color-…)`, `var(--radius-…)` and `var(--font-…)`. Overriding those variables on a wrapper element re-themes everything inside it.
  - **Shadows don't follow this.** `shadow-border` is compiled with the ink color written in, so on a dark theme card edges would disappear. This needs an explicit page-theme rule.
- **Preview:** the studio preview (`PagePreviewCard` in `src/components/studio/page-preview.tsx`) renders the same public components, scaled. Whatever themes the public page also themes the preview.
- **Stored page data:**
  - Columns: `creations.layout` (`simple` | `visual`), `data` (JSON text) and `logo_image_id`.
  - Data is re-validated when read (`parseLinksData` and `parseContactData` in `src/lib/creations.ts`). A theme should follow the same pattern.
- **QR colors:** the studio's QR colors (`COLOR_PRESETS` Ink, Invert, Navy and Forest, with the `isLowContrast` check in `src/lib/qr.ts`) are local state only. They aren't saved, and they aren't connected to the page.
- **Fonts:** fonts load from Google Fonts in `src/routes/__root.tsx` on every page, including public ones. Each visitor's IP address therefore goes to Google, which undercuts the footer's "Visits are counted anonymously" promise.
- **Transparent logos:** `readImageFile` in `src/lib/qr-client.ts` flattens transparent logos onto `#faf8f4` when the browser can't encode WebP. On any non-paper theme, those logos get a paper-colored box baked in.
- **Image deletion:** `saveCreation` in `src/lib/creations.functions.ts` deletes every image of a page that isn't its logo or a link cover. New image kinds (banner, photo) must be added to its `referenced` list, or they are deleted on the next save.
- **Analytics:** link clicks are matched by **position** (`linkIndex`, resolved in `recordEvent`, `src/lib/analytics.server.ts`). Stats are grouped by `target_url` (`src/lib/analytics.functions.ts`). Contact actions are a fixed list (`CONTACT_ACTIONS` in `src/lib/analytics.ts`).

---

## 2. Principle: custom, but still an Imprint page

People choose **values for a small set of design tokens**, never CSS. Imprint derives everything else with its own rules, so every combination keeps Imprint's structure, rhythm and quality bar.

| Fixed for every page (Imprint's identity) | Customizable (from curated or validated sets) |
|---|---|
| One-column layout (`max-w-md`), header, content, footer order | Theme preset |
| Spacing scale, type scale, line lengths | 4 seed colors: background, text, cards, accent |
| Motion (`stagger-in`, `pressable`), reduced-motion support | Font pairing (display font only; body text stays IBM Plex Sans) |
| Focus rings, 44px touch targets, icon set (lucide) | Corners: Sharp, Soft, Round |
| Body font IBM Plex Sans | Card style: Filled, Outline, Raised, Plain |
| Readability floor (WCAG 2.2 AA), enforced on the server | Background: solid, gradient, or a print-style pattern |
| Footer privacy line and report link | Header alignment, logo style, banner image |
| No custom CSS, HTML, scripts or remote URLs | Default link view (List or Cover) |
| The studio and app chrome never change, only the page and its preview | "Powered by Imprint" (paid gate, later) |

**Guardrails:**
1. **Seeds, not tokens.** People pick 4 colors; Imprint derives muted text, borders, wells, rings, button labels and shadows using the same relationships the default theme uses. Every page then has the same internal harmony.
2. **Readability is enforced.** A failing color is adjusted to the nearest passing shade (with a visible note), never silently accepted. The server applies the same function, so stored pages are always valid.
3. **Fonts come in curated pairs.** There are no uploads and no arbitrary Google fonts. The display font varies; the reading font is always IBM Plex Sans.
4. **Presets are written by Imprint**, named in print vocabulary (Paper, Newsprint, Riso, Blueprint…), with Paper (today's look) as the default. Existing pages don't change.
5. **The page and its QR code match.** Each theme suggests QR colors that are safe to scan.

---

## 3. Styling system

### 3.1 Themes (presets)

Starting values below. Final shades are tuned during the build, and **every preset must pass the readability tests** (section 8).

| Preset | Character | Background / text / accent | Font pair | Corners | Cards | Background style |
|---|---|---|---|---|---|---|
| **Paper** (default) | Today's look, unchanged | `#F3EFE8` / `#1A1814` / ink | Editorial | Soft | Filled | Solid |
| **Ink** | Dark paper | `#1A1814` / `#F3EFE8` / paper | Editorial | Soft | Filled | Solid |
| **Navy** | Matches the QR "Navy" preset | `#F7F4EF` / `#1E3A5F` / navy | Bookish | Soft | Outline | Solid |
| **Forest** | Matches the QR "Forest" preset | `#F4F7F2` / `#1F3D2B` / forest | Warm | Round | Filled | Grain |
| **Newsprint** | Grey newsprint, rules between links | `#EEEDE8` / `#111111` / ink | Bookish | Sharp | Plain | Grain |
| **Terracotta** | Warm clay | `#F6ECE4` / `#3A2219` / `#A8461F` | Warm | Round | Filled | Gradient |
| **Riso** | Risograph spot colors | `#FBF5EE` / `#1D2A6B` / `#E8467C` | Poster | Soft | Outline | Halftone |
| **Blueprint** | White lines on blue | `#1F4E8C` / `#EEF4FF` / `#EEF4FF` | Technical | Sharp | Outline | Grid |
| **Gallery** | Stark white, minimal | `#FFFFFF` / `#111111` / ink | Plain | Sharp | Raised | Solid |

### 3.2 Customizer (Style tab)

| Group | Options | Notes |
|---|---|---|
| Colors | Background, Text, Cards, Accent | Reuses the studio's `ColorField` (picker plus hex). Also "From my logo" and "Reset to theme". Adjusted colors show "Adjusted for readability". |
| Font | 7 pairs (3.3), each previewed in the page title | Font files load on demand in the studio. |
| Corners | Sharp, Soft, Round | Sets the `--radius-*` scale. Round makes list rows pills. |
| Cards | Filled, Outline, Raised, Plain | Plain draws thin rules between rows instead of cards. |
| Background | Solid, Gradient, Grain, Dots, Grid, Halftone, Marks | Patterns are generated by Imprint from the theme colors at low strength. "Marks" uses the QR finder-square motif from the logo, a brand tie-in. |
| Header | Align: Center or Left. Logo: Card (today), Circle, Plain | Circle suits portrait photos and avatars. |
| Banner | Upload, position (Top, Center or Bottom), Remove | 3.5 below |
| Link view | List or Cover (the existing `layout`, moved here from Content) | Visitors can still switch views. |

### 3.3 Font pairs (self-hosted, all SIL Open Font License, from Fontsource)

| Pair | Display (titles, section headers) | Body |
|---|---|---|
| Editorial (default) | Instrument Serif | IBM Plex Sans |
| Bookish | Newsreader | IBM Plex Sans |
| Warm | Fraunces | IBM Plex Sans |
| Grotesk | Space Grotesk | IBM Plex Sans |
| Poster | Bricolage Grotesque | IBM Plex Sans |
| Technical | IBM Plex Mono | IBM Plex Sans |
| Plain | IBM Plex Sans 600 | IBM Plex Sans |

- **Self-host every font**, including Imprint's own, and remove the Google Fonts link from `__root.tsx`. Public pages then make no third-party requests at all.
- A public page loads only its display font. Preload the title weight, use `font-display: swap`, and include the Latin and Latin Extended subsets.

### 3.4 Color engine and readability guard: `src/lib/color.ts` (pure, shared by studio and server)

- **Conversions:** hex ↔ OKLab/OKLCH, from the standard formulas, in a small own module with no new dependency. Move `contrastRatio` and the luminance helpers out of `src/lib/qr.ts` into this module, and re-export them from `qr.ts` so existing imports keep working.
- **Seeds → derived tokens:**
  - **Text:** `muted-foreground` is text mixed toward the background, stopping where it still passes 4.5:1 on both background and cards.
  - **Surfaces:** `border` and `input` are text at about 12–15% over the cards; `well` is text at about 6% over the cards.
  - **Interactive:** `ring` is the text color; `primary` is the accent. `primary-foreground` is whichever of text, cards, white or black passes 4.5:1 on the accent.
  - **Shadows:** the card-edge and lift shadows are tinted with the text color.
  - **Color scheme:** `color-scheme` is `light` or `dark`, from the background's lightness.
- **Rules (WCAG 2.2 AA):**
  - Text and muted text are at least 4.5:1 on the background and on cards.
  - Accent button labels are at least 4.5:1 on the accent.
  - The accent as icons, badges and focus ring is at least 3:1 on the background and cards.
  - Pattern strength is capped so text still passes against the pattern's strongest mark.
- **`ensureContrast(fg, bg, min)`** moves the color's OKLCH lightness away from the background until it passes. It returns the colors it adjusted, so the studio can say so.
- **`paletteFromPixels(pixels)`** ("From my logo"): sample the logo onto a 64×64 canvas, cluster the opaque pixels in OKLab (k = 5), and propose 3 palettes (Light, Tinted, Dark). All three pass through the guard.

### 3.5 Header banner

> **Superseded 18 Oct 2026** by the page photo in `plans/reorder-and-photo.md`: Banner (full width with a fade, the new default), Whole page, and Framed (the look described below).

- **Size and placement:** an optional photo across the top of the page, 3:1, with corners from the theme and `object-position` taken from the chosen position.
- **Text is never drawn on the photo.** The title and bio sit below it on the theme background, so the banner needs no readability layer. With the Circle logo style, the logo overlaps the banner's bottom edge.
- **Upload:** through the existing image pipeline (raster only, type re-checked when served, sandboxed). New upload size: `BANNER_UPLOAD` (about 1200px wide) in `src/lib/creations.ts`. Its id is stored in the theme and added to `saveCreation`'s `referenced` list.

### 3.6 Branding footer and the entitlement check

- **Footer:** `PublicPageFooter` shows "Powered by Imprint" unless the theme sets `hideBranding` **and** the owner's plan allows it. The privacy line ("Visits are counted anonymously…") and a small report link always stay. They keep pages honest and help visitors spot look-alike phishing pages.
- **Entitlement check:** `src/lib/entitlements.ts`:
  - `type Entitlements = { customColors, allFonts, banner, hideBranding, brandKit, maxLinks, maxHeaders, maxTextBlocks, maxSocials, maxFeatured, contactExtras }`
  - `FREE` allows everything except `hideBranding`, with these limits: 12 links, 6 headers, 4 text blocks, 12 socials, 1 featured link, 3 phones, 3 emails, 3 contact links.
  - `entitlementsFor(libraryId)` returns `FREE` today; later it reads the subscription.
- **It applies twice:**
  - **On save:** limits are enforced and options the plan doesn't include are dropped.
  - **On render:** `resolveTheme(settings, entitlements)` ignores any option the plan doesn't include. A lapsed plan therefore falls back to the preset's value, never to a broken page, and renewing restores the creator's choices, which stay stored.
- **No paid control is shown in the studio** until a paid plan exists.

### 3.7 More tools

- **"Use page colors" for the QR code** (QR code tab): sets the QR foreground and background from the theme. It only does so when the result is dark-on-light and passes `isLowContrast`; otherwise it falls back to ink on white. The printed code then matches the page.
- **Templates** (section 4.4): content plus style starting points.
- **Brand kit** (later): an account-level default style ("Use this style for all my pages"), stored in the same shape in `libraries.theme`.

---

## 4. Content features (first batch)

### 4.1 Link Hub

- **Items, in any order:**
  - `link` (as today, plus an optional "Highlight")
  - `header`: a section header up to 40 characters, set in the display font
  - `text`: a short plain-text block up to 240 characters, cleaned like the bio
- **Reordering:** with "Move up" and "Move down" buttons on each item. They are keyboard-accessible and need no drag-and-drop library; drag can come later.
- **Section headers:** a header is only shown when at least one item follows it before the next header. Empty sections disappear. In Cover view, headers and text blocks span both columns.
- **Highlighted link:** at most 1 (`maxFeatured`). It gets a full-width card on the accent color; in Cover view it spans both columns with a 16:9 cover.
- **Social icons row:** up to 12 profiles (4.3). Placed under the bio or above the footer. Round 44px icon buttons on the card surface, with icons drawn in the **theme's text color, never brand colors**, so they always match the page. Each has an `aria-label` and a `title`.
- **Limit:** links go from 8 to 12, through the entitlement check.

### 4.2 Contact page

- **Photo:** a portrait, shown in the Circle style, separate from the logo. With both, the photo leads and the logo shows small beside the organization.
- **Text fields:** job title (shown as "title · organization"); pronouns (optional, shown small under the name); a short note (up to 240 characters).
- **Contact details:**
  - Up to 3 phones and 3 emails, each labelled Mobile, Work or Home.
  - An address (one field of up to 3 lines) with an "Open in Maps" row. It is a plain link to a maps search, never an embedded map, so visitors don't load anything from a third party.
  - Up to 3 extra links (for example "Book a call").
- **Social icons row:** the same component as on Link Hubs.
- **"Save contact" (vCard 3.0, `encodeVCard` in `src/lib/qr.ts` and `src/routes/api/vcard.$id.ts`):**
  - New fields: `TITLE`; typed `TEL` and `EMAIL` (`TYPE=CELL`, `WORK`, `HOME`); `ADR`; `URL` for the extra links; `X-SOCIALPROFILE` for social profiles.
  - `PHOTO;ENCODING=b;TYPE=JPEG|PNG`, embedded from the stored image.
  - **Lines folded at 75 bytes**, as the vCard standard requires. The current encoder doesn't fold, and an embedded photo makes very long lines.

### 4.3 Social profiles (shared by both page kinds)

- **Safe by construction.** Each profile is stored as `{ id, platform, handle }`. The URL is **built from Imprint's template** for that platform, with a per-platform handle check, so no arbitrary URL can be planted.
- **Pasted URLs:** pasting a full profile URL works when its host matches the platform; the handle is extracted from it.
- **Starting list** (full list in code):

| Platform | URL template | Handle |
|---|---|---|
| Instagram, Threads | `instagram.com/{h}`, `threads.net/@{h}` | letters, digits, `.` and `_`, up to 30 |
| TikTok | `tiktok.com/@{h}` | letters, digits, `.` and `_`, 2–24 |
| X | `x.com/{h}` | letters, digits and `_`, up to 15 |
| YouTube | `youtube.com/@{h}` | letters, digits, `.`, `_` and `-`, 3–30 |
| Facebook, LinkedIn, GitHub, Twitch, Pinterest, Behance, Dribbble | the platform's profile URL | per-platform pattern |
| Spotify, SoundCloud, Bandcamp, Substack | a URL whose host must be that platform | checked with `normalizeLinkUrl` plus a host match |
| WhatsApp, Telegram | `wa.me/{digits}`, `t.me/{h}` | digits only; letters, digits and `_` |
| Email | `mailto:` | the existing `EMAIL` check in `src/lib/creations.ts` |
| Website | any address | `normalizeLinkUrl` |

- **Icons:** from `simple-icons` (CC0 icon data), importing only the icons used. Some brands have asked that collection to remove their logos, so check what it ships at install time. Platforms without an icon get a neutral glyph with the platform name.

### 4.4 Templates (content plus style starters)

- **When they appear:** the template picker shows on "Start new page" and when a page tab is empty.
- **What a template is:** a preset plus placeholder items with labels only and no addresses. The existing sanitizer already leaves unfinished rows off the page, so nothing goes public until it's filled in.
- **Replacing a draft:** choosing a template on a page that isn't empty asks before replacing it.
- **Defined in** `src/lib/templates.ts`.

| Template | Kind | Preset | Starting structure |
|---|---|---|---|
| Creator | Link Hub | Riso | Socials under bio; Latest, Shop, Work with me |
| Café / Restaurant | Link Hub | Terracotta | Highlight "Order online"; Menu; Visit us (text block: hours and address) |
| Event | Link Hub | Ink | Highlight "Get tickets"; Schedule; Venue |
| Portfolio | Link Hub | Gallery | Cover view; Work; About (text) |
| Musician | Link Hub | Blueprint | Highlight "New release"; socials: Spotify, YouTube, Instagram |
| Small shop | Link Hub | Forest | Highlight "Shop now"; Collections; Help |
| Business card | Contact | Paper | Photo, title, work phone and email, website |
| Freelancer | Contact | Navy | Photo, links "Portfolio" and "Book a call", socials |
| Real estate | Contact | Newsprint | Photo, mobile phone, address, link "Listings" |

---

## 5. Architecture

### 5.1 Data
- **Migration** (next free number when this ships; Netlify rejects a number at or below one already applied, and the usernames plan uses 0007 and 0008): `alter table creations add column theme text not null default '{}'`. Existing pages read `{}`, which means Paper, exactly today's look.
- **Theme JSON, version 1.** `src/lib/theme.ts` holds the presets, `sanitizeTheme` and `parseTheme` (re-validated on read, the same pattern as `parseLinksData`), and `resolveTheme`.
  - `{ v: 1, preset, palette?: { background, ink, surface, accent }, font?, corners?, cards?, backdrop?, header?: { align, media }, banner?: { imageId, focus }, linkView?, hideBranding? }`
  - Values are enums or strict `#RRGGBB` only. Unknown keys are dropped. The whole value is capped at 2 KB.
  - **The preset id is stored with only the changes on top of it**, not the resolved colors. An improved preset then reaches every page that uses it.
- **Link Hub data, version 2:** `{ v: 2, bio, items: (link | header | text)[], socials, socialsAt: 'top' | 'bottom' }`.
  - Links keep today's fields and add `id` (8 characters, persisted from the studio's existing row keys) and `featured`.
  - `parseLinksData` still reads version 1 (`{ bio, links }`).
  - For one release, saves also write a flat `links` array, so a previous code version still running during a deploy shows the links. A later release stops writing it.
- **Contact data, version 2:** `{ v: 2, name, pronouns, title, org, phones[], emails[], website, address, note, photoImageId, socials, links[] }`.
  - `parseContactData` still reads version 1 (single `phone` and `email`).
  - For one release, saves also write the first phone and email in the old fields.
- **Images:**
  - **Uploads:** `saveCreation` accepts `photoUpload` and `bannerUpload` the same way as `logoUpload`, with new size limits `PHOTO_UPLOAD` and `BANNER_UPLOAD`.
  - **No accidental deletes:** photo and banner ids go into the `referenced` list, so they survive saves.
  - **Location data:** strip EXIF and other metadata blocks from JPEGs on the server in `decodeImageDataUrl`, for every upload. Today only the studio's canvas re-encode removes them, so a hand-made request could publish a photo with GPS data.
- **Transparent logo fix:** in `readImageFile` (`src/lib/qr-client.ts`), try PNG before JPEG, and flatten only images with no transparency. Logos then stay transparent on every theme.

### 5.2 Rendering
- **One wrapper:** `src/components/page-theme.tsx` adds `ThemeScope`, which renders `<div class="page-theme" data-cards data-corners data-backdrop data-align data-media style={cssVars}>`. Both the public routes (`src/routes/l/$id.tsx`, `src/routes/c/$id.tsx`) and `PagePreviewCard` use it. Because the public components only use token utilities, most of them need no changes for colors, corners or fonts.
- **Resolved on the server:** each route loader resolves the theme on the server, with the owner's entitlements, and returns the CSS variable map. Server rendering then has no flash of unstyled content.
  - **Safe styles:** the inline style object is built only from known variable names and validated values, so no CSS injection is possible.
  - **Same in the studio:** the studio resolves the theme in the browser for its live preview, using the same functions.
- **`styles.css` rules under `.page-theme`:**
  - Shadows: `.shadow-border` and `.shadow-border-hover` are redefined from `--page-edge` and `--page-lift` (the dark-theme fix from section 1).
  - Card variants: Outline is a transparent card with a hairline; Raised has a stronger lift; Plain has no card, with divider rules.
  - Background patterns (CSS gradients, plus a small Imprint-made SVG for grain and Marks), banner, header alignment, and logo media styles.
- **Whole-document styling:** public pages also set the document background, `color-scheme` and the `theme-color` meta from the theme. Overscroll areas and the mobile browser bar then match. Check that the route's `theme-color` replaces the root one.
- **Fonts:** a registry (`src/lib/theme-fonts.ts`) maps each pair to its Fontsource CSS (imported with Vite's `?url`). The route head adds the stylesheet and preloads the display font file.
- **Home pages:** the usernames plan's shared `src/components/link-hub-page.tsx` (for `/username` and `/h/<code>`) must render through `ThemeScope` too.

### 5.3 Studio
- **Tabs:** pages get `Content | Style | QR code` at the top of the form, using the existing `Segmented` (`src/components/stats/segmented.tsx`). The Text payload shows only the QR settings. Switching to Style shows the page preview; switching to QR code shows the QR preview.
- **New components** in `src/components/studio/`:
  - `style-fields.tsx`: the theme gallery (a radio group of mini page swatches showing background, card, "Aa" in the display font and an accent dot) and the customizer
  - `color-field.tsx`: `ColorField`, moved out of `qr-generator.tsx`
  - `social-fields.tsx`
  - `template-picker.tsx`
- **Updated:**
  - `link-fields.tsx`: item types, highlight toggle, move up and down, socials
  - `contact-fields.tsx`: photo, title, pronouns, repeatable phones and emails, address, note, links, socials
  - `drafts.ts`: drafts gain `theme`, `items` and `socials`; the request and merge functions carry the new uploads
  - `qr-generator.tsx`: tabs, and "Use page colors"
- **Saving:** autosave keeps working through `useCreationSync` with no changes, since style edits are part of the draft.

### 5.4 Analytics
- **Clicks by id:** visitor clicks send `{ type: 'click', target: <item id> }`, and still send `index` for pages already open in a browser. `recordEvent` resolves the id through one helper, `pageTargets(kind, data)`, covering links, the highlighted link, socials and contact links, and stores the address and label as today. Clicks then stay correct even when the page was edited after the visitor loaded it.
- **Contact pages:**
  - accept `click` events for socials and extra links
  - `CONTACT_ACTIONS` gains `map`
- **Stats:** the stats panel's link list uses `pageTargets` instead of `parseLinksData(...).links`. Socials appear with their platform name. Headers and text blocks are never tappable.

### 5.5 Security and privacy (summary)
- **No custom code:** no custom CSS, HTML or scripts; theme values are enums or strict hex, resolved on the server.
- **No outside resources:** no remote URLs in themes, and fonts are self-hosted, so public pages make no third-party requests.
- **Social links:** built from templates with checked handles; every other address goes through `normalizeLinkUrl`.
- **Text:** headers, text blocks and notes are plain text, cleaned like labels and the bio, with no auto-linking.
- **Images:** the existing raster image pipeline, plus metadata stripping on the server.
- **Readability:** enforced on the server, not only in the studio.
- **Footer:** hiding "Powered by Imprint" (paid, later) keeps the privacy line and the report link.
- **Phishing risk:** custom styling makes convincing look-alike pages easier. The free-tier footer plus the report and takedown flow from the usernames plan are the safeguards. Ship that flow before promoting custom-styled pages widely.

---

## 6. Interplay with `plans/usernames.md`
- **Migration numbers:** whichever plan ships first takes the next free number; the other takes the one after.
- **Theme column:** `creations.theme` is cleared when an account is deleted (the column belongs to the row), and banner and photo images cascade like logos.
- **Home pages:** the Home page (`/username`, `/h/<code>`) shows its page's own theme.
- **Image caching:** the cache tag and purge rules for images in the usernames plan also cover banners and photos.

---

## 7. Build order

| Phase | What | Visible change |
|---|---|---|
| **A. Foundation** | `color.ts` (moving the contrast helpers from `qr.ts`), `theme.ts`, `entitlements.ts`, the migration, `ThemeScope` on `/l`, `/c` and the preview, `.page-theme` CSS (shadow fix), self-hosted fonts replacing Google Fonts, the transparent-logo fix, EXIF stripping | **None**: existing pages must look identical (compare screenshots) |
| **B. Style tab** | Content/Style/QR code tabs, presets, customizer, banner, "From my logo", "Use page colors" | Pages can be styled |
| **C. Link Hub content** | Version 2 data with compatibility writes, headers, text blocks, highlighted link, socials row, clicks by item id, stats via `pageTargets` | New Link Hub features |
| **D. Contact content** | Version 2 contact data, photo, title, pronouns, multiple phones and emails, address and Maps, links, socials, vCard upgrade | Richer contact pages |
| **E. Templates** | `templates.ts` and the picker | Starting points |
| Later | Brand kit (`libraries.theme`, "Use for all my pages"), dark variants that follow the visitor's device, per-theme share images (`og:image`), scheduled links, drag-to-reorder, hiding the footer once paid plans exist, removing the compatibility writes | |

---

## 8. Tests
Each new test file gets added to the `npm test` list in `package.json`.

- **`src/lib/color.test.ts`:**
  - conversions round-trip; `ensureContrast` reaches each target
  - **every preset passes every readability rule**
  - 500 random seed palettes always resolve to passing tokens
  - `paletteFromPixels` on fixed pixel sets
- **`src/lib/theme.test.ts`:**
  - `sanitizeTheme` drops unknown keys and bad values
  - CSS-injection attempts (`red;}body{…`, `url(javascript:…)`, `expression(`) are rejected
  - the 2 KB cap holds
  - `{}` resolves to exactly today's tokens
  - entitlement downgrade falls back to the preset; `hideBranding` is ignored unless the plan allows it
- **`src/lib/creations.test.ts`:**
  - version 1 → 2 parsing for both page kinds, and the compatibility fields are written
  - item limits and highlight limit
  - empty sections are hidden
  - socials: URL built per platform, pasted URLs, hosts that don't match and invalid handles rejected
- **`src/lib/qr.test.ts` (vCard):** `TITLE`, typed `TEL` and `EMAIL`, `ADR`, `X-SOCIALPROFILE`, `PHOTO`, folding at 75 bytes, escaping.
- **`src/lib/analytics.test.ts`:** a click by item id, the index fallback, a social click on a contact page, the `map` action.
- **`src/lib/page-preview.test.ts`:** the preview with headers, text blocks, a highlighted link and socials.
- **`src/lib/images` tests:** EXIF and other metadata blocks are stripped from JPEGs, and the image bytes are otherwise unchanged.

---

## 9. Verification
- Run `npm run typecheck`, `npm test`, `npm run lint` and `npm run check:auth`.
- **Phase A gate:** take screenshots of existing `/l/<id>` and `/c/<id>` pages on mobile and desktop before and after with Playwright (already a dev dependency); they must match. In the browser's network panel, the page makes no requests to Google.
- **`npm run dev`, then in the studio:**
  - apply each preset and check the live preview matches the published page
  - pick an unreadable text color and see the "Adjusted for readability" note; the published page uses the adjusted color
  - "From my logo" offers 3 palettes
  - upload a banner, save twice, and it is still there (not deleted by the image cleanup)
  - a transparent PNG logo stays transparent on Ink and Blueprint (also check Safari)
  - "Use page colors" produces a QR code that scans with a phone camera
- **Link Hub:** add headers, a text block, a highlighted link and socials; reorder with the keyboard; an empty section is hidden; clicking a social icon shows up in Analytics under the platform name.
- **Contact:** add a photo, title and multiple phones; "Save contact" imports the photo, title and all numbers on iOS and Android; "Open in Maps" opens a search.
- **Accessibility:** run an axe check on Paper, Ink and Riso pages; navigate with the keyboard only; with reduced motion turned on there are no entrance animations.
- **Templates:** each one fills the draft, and nothing is published until its addresses are entered.
- Deploy, then repeat the smoke checks on production.

---

## Implementation status (15 Oct 2026)

All five phases are built, committed (e079173) and live on imprint-qr.netlify.app; migration 0007 applied with the deploy.

**Where it differs from the plan above:**
- **Migration number:** page themes took `0007_page_theme.sql`. The usernames plan now uses 0008 and 0009.
- **Report link:** not added to the footer yet. There is no report or takedown flow to point it at; add it with that flow from the usernames plan.
- **Saving a theme:** the theme is stored as chosen, and the plan's limits apply only when the page is shown. Dropping options on save would delete the creator's stored choices, which defeats "renewing restores them".
- **Header alignment and logo frame** are stored as top-level `align` and `media` keys, not a nested `header` object.
- **Default link view:** stays the existing `layout` column (moved to the Style tab), not a theme key.
- **Contact pages:**
  - Pages are shown even with only social profiles.
  - The contact photo is always round and is encoded as JPEG, so "Save contact" can embed it.
  - The vCard also gains the `N` line, which vCard 3.0 requires.
- **Pattern backgrounds:** when a pattern would leave text short of contrast, the pattern fades (strengths 1 → 0) rather than the text color changing further.
- **Two fixes found along the way:**
  - A hydration mismatch: the first draft row had a random key.
  - "Username" for social profiles now reads "Instagram username" and so on, so it can't be confused with the account username.

**Verified:**
- Typecheck passes; 170 app tests and 48 script tests pass. New test files: color, theme, images, socials, templates.
- Lint has the same 5 errors and 4 warnings as before the work (all pre-existing).
- The production build passes.
- **Phase A gate:** existing pages compared pixel by pixel before and after differ only by a few font-hinting pixels (Fontsource versus Google files). There are no third-party requests on public pages.
- **Browser checks:**
  - every preset, plus banners surviving later saves
  - "From my logo", the readability note, "Use page colors"
  - headers, text blocks, highlight, socials and reordering
  - clicks counted by item id, contact taps, and links in Analytics
  - the full vCard, with its photo
  - templates, including the confirm before replacing
  - reopening and editing from My creations
  - transparent logos without a WebP encoder (simulated Safari)

**Not verified yet:**
- Real Safari and iOS/Android contact import of the vCard.
- An axe accessibility scan.
- A deploy-preview run of the migration.