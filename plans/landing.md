# Identicuz website: a separate marketing site on identicuz.com, built on Wello's design

## Context

Imprint is now **Identicuz** (it was going to be Lyynki). You want a marketing website that:
- is a **separate project and deployment**, not part of the studio
- lives on the **main domain, `identicuz.com`**; the studio moves to **`studio.identicuz.com`** later
- copies the **Wello** template (https://the-wello.webflow.io/): its fonts, styles, section structure and, for now, its colours. The logo will change.
- has a **Demo** section where people can try the app
- shows **three paid plans**: Creator, Pro, Abundance
- has **a dedicated page for each service**, with **Playable ads** getting its own page, to rank on Google and get cited in AI answers (Google AI Overviews, ChatGPT, Perplexity, Claude)

**Stack:** TanStack Start, React + Vite, Tailwind CSS v4, Zustand only if it's needed. That's the studio's stack too, so both projects share tooling and habits.

**Where things stand (checked 2026-11-03)**
- **Domain:** `identicuz.com` isn't bought yet; it will be this week.
- **Hosting:** the studio still runs on Netlify (`imprint-qr.netlify.app`). Moving to Cloudflare (`plans/infrastructure.md`) comes first. Payments, MCP, AI mascots and paid/sold usernames are built after that move.
- **Studio code (`main` at `7369bc8`):** `/` is the studio. Built: Link Hub and contact pages, text QR codes, 9 templates, 9 page themes, PNG/SVG export, QR-vs-link analytics with CSV export, passcode library. Usernames are partly built (claiming one exists in `src/lib/username.ts`; `/@username` home pages and `/h/<code>` don't). `entitlements.ts` always returns FREE.
- **The empty folder `C:\Users\cozim\Desktop\inspo\LT_IMP`** is where I'd create the new project (your call on the final repo name; `identicuz-site` below).

### What I found in `infrastructure.md` (your question)
You remembered it mostly right, with one gap:
- **Yes:** the main domain serves the **public pages** (`/l/<id>`, `/c/<id>`, `/i/<id>`, `/api/e`, later `/@username` and `/h/<code>`) and the studio sits on the **`studio.` subdomain** (§2, §4.2). `payments.md` line 5 adds that the main domain is also for **marketing**.
- **The gap:** `infrastructure.md` never mentions a landing page. It sent **all of the main domain to the single app Worker**. With a separate website, the main domain has two owners, so the routing is split by path (§3 below). `infrastructure.md` has been updated to match.
- Other plans this one overrides: `payments.md` ($1 trial → $5.99/mo, one plan) and `mcp.md` §Context ("MCP is a paid add-on on top of the $5.99 subscription"). Both are now three tiers (§5), and both files have been updated (§11).

---

## 1. What we take from Wello (the design analysis)

### 1.1 Design tokens (read from Wello's CSS variables)

| Token | Desktop | ≤ 479px | Notes |
|---|---|---|---|
| Font | **Montserrat** | — | Weights 400, 500, 600, 700. Body is 500. |
| `heading-1` | 69px / 110%, 600, UPPERCASE | 40px | Hero only |
| `heading-2` | 64px / 111%, 600, UPPERCASE | 32px | Section titles; the last line is often orange |
| `heading-3` | 32px / 111%, 600, UPPERCASE | 20px | Card titles, FAQ questions, heading badges |
| `big-number` | 110px, 700 | — | Text filled with `linear-gradient(90deg, white → transparent)`; 35° and black variants |
| Paragraphs | 24 / 20 / 16 / 15px, line-height 110% | 20 → 18px | |
| Button | 16px, 600, Capitalize | — | |
| `primary` | **#ff6f00** orange | | |
| `secondary` | **#e2ff82** lime | | |
| Text / background | #000 / #fff | | |
| Border | #0003 (black 20%), 1px | | |
| Glass | #ffffffb8 | | |
| Grey | #e6e6e6 | | |
| Gradients | `#00000052 → #0000` (light), `#00000082 → #000` (dark), 135° | | Button and arrow-pill fills |
| Radius | buttons/cards 30px (15px on phones), large 42px, small 11px, nav 50px, footer top 40px | | |
| Spacing | 12 · 20 · 30 · 35 · 42 · 50px | | Sections pad 50px top/bottom (35px on phones) |
| Container | max 1240px, 10px side padding | | |
| Breakpoints | ≥1280, ≤991, ≤767, ≤479 | | |

### 1.2 Wello's sections

| # | Section | Layout | Behaviour |
|---|---|---|---|
| 0 | Nav (fixed) | White pill with a 1px border and `blur(10px)`: logo · 4 links (20px, 600, uppercase) · dark pill button | Hamburger at ≤991px; the menu slides down |
| 1 | Hero | Lime text card (H1, paragraph, button) + orange photo card; a chrome star overlaps both | The star floats; things shift with the mouse |
| 2 | File-cards | 4 cards, 680px tall, `position: sticky; top: 165px`. Three photos with a white question badge, then a big logo card with a button | They pile on top of each other as you scroll (CSS only) |
| 3 | About | Photo + H2 + lime text cell + two orange cells with chrome objects | Floating decorations |
| 4 | Bento | 5-column grid: orange/lime cells, three big-number cells, a centre photo with round icon badges | Mouse parallax |
| 5 | Slider | H2 (last line orange) + arrow pill; 395px cards on 3D-glass backgrounds, a title badge and bullet badges | Arrows |
| 6 | Screenshots | Centred H2, three phone screenshots on a lime + orange radial gradient, one button | Floating decorations |
| 7 | Tabs ("Pricing") | H2, 3-tab pill switcher, a large tab card ("Includes:" list), small centred CTA | Tabs |
| 8 | Testimonials | Photo cards with a glass quote panel; a lime star-rating cell + a grey cell with two big numbers | Slider |
| 9 | CTA | Full-width card on an orange glass image, white centred H2, two buttons | — |
| 10 | FAQ | "FAQ" on the left, 9 bordered accordion items on the right; the arrow is three CSS bars | Opens with a dark fill and a slide |
| 11 | Footer | Orange block: links · giant white logo · links; button; legal links | — |

### 1.3 Signature interactions
1. **The pill button:** label + 45px orange circle in a bordered, gradient-filled pill. On hover the circle **grows across the whole pill** and shows "Get [logo]"; pressing it scales it to 95%. Variants: dark + orange circle, dark + white circle, light.
2. **Sticky stacking cards** (CSS `position: sticky`).
3. **Mouse parallax** (GSAP `quickTo`: depth × strength, items 40, icons 56, backgrounds −24, eased over 0.9–1.8s, back to 0 when the mouse leaves).
4. **Floating** chrome decorations.
5. **Arrow pill** for sliders (hover grows to 110% with a glass fill).
6. **FAQ accordion** with the three-bar arrow.

### 1.4 What we must not copy
Wello is someone else's template. Its **layout, spacing and token values** are fine to reuse. **Its photos, 3D renders, wordmark, "Get WELLO" SVG and all of its text are not.** We replace every one (§9). Wello's **testimonials and star ratings** stay out until Identicuz has real reviews.

---

## 2. Decisions

| # | Decision | Recommendation | Why |
|---|---|---|---|
| D1 | Separate project | **Own repo and Cloudflare Worker (`identicuz-site`)**, in `LT_IMP` | Your requirement. It ships and is redeployed on its own; a broken site can't break the studio, or the reverse. |
| D2 | Rendering | **TanStack Start with prerendering**: every marketing page is built to static HTML at deploy time | Fastest pages, nothing for crawlers to run, no database. The Worker only runs for the few dynamic paths (§3). |
| D3 | Hosting | **Cloudflare Workers with static assets**, via `@cloudflare/vite-plugin` | Where the studio is moving. The site doubles as a small rehearsal for that move. |
| D4 | Username URLs | **Decided (2026-11-03): `identicuz.com/@name`** | No username can ever collide with a marketing page, every SEO slug is ours forever, the app needs one route, and user pages can't pass as official ones. |
| D5 | Demo | **The studio serves a small embeddable demo route; the website shows it in an iframe** | The website stays separate and never copies studio code, and the demo is always the real app. §6. |
| D6 | Colours | **Wello's orange and lime for now**, as tokens | One file to change later. |
| D7 | Animation | **`motion`**, not GSAP | Smaller, and handles reduced motion. |
| D8 | Zustand | **Not at the start.** Add it only when two distant parts of the page share state that doesn't belong in the URL | Local state and URL search params (e.g. `?billing=yearly`, §5) cover everything planned. |
| D9 | Unreleased features | Shown with an honest **"Coming soon"** badge and a **waitlist**, never a buy button | Payments, MCP, mascots, custom pages and playable ads aren't built. Selling or implying what doesn't exist is a consumer-law problem. |

---

## 3. Domains and routing

### 3.1 Now (this week): domain bought, studio still on Netlify
```
identicuz.com      ─► Worker "identicuz-site" (static pages + /api/waitlist)
www.identicuz.com  ─► 301 to identicuz.com
"Open the Studio"  ─► STUDIO_URL = https://imprint-qr.netlify.app  (one env var)
```
The website can go live before the studio moves.

### 3.2 After the Cloudflare move (`infrastructure.md` phase 4)
Two Workers share the main domain. Cloudflare picks the **most specific route**, so the app claims its paths and the website gets the rest:

| Route | Worker |
|---|---|
| `studio.identicuz.com/*` | app (`identicuz`) |
| `identicuz.com/l/*`, `/c/*`, `/i/*`, `/h/*`, `/@*` | app |
| `identicuz.com/api/qr`, `/api/vcard/*`, `/api/e` | app |
| `identicuz.com/*` (everything else) | website (`identicuz-site`) |

- `infrastructure.md` §2 and §4.2 now use these path routes, and its diagram shows the website Worker. Staging mirrors it (`staging.identicuz.com`).
- `STUDIO_URL` becomes `https://studio.identicuz.com`. The Netlify redirect rules (§10 of that plan) stay as written, with the new names.
- **Usernames are `/@name` (D4).** So the website never forwards traffic to the app, and new website pages never need a username reserved first. The website's 404 page tells people who type a bare name that profiles live at `identicuz.com/@name`.
- **Risk to keep in mind** (`infrastructure.md` D2): if a user's page gets flagged by Google Safe Browsing, the whole `identicuz.com` can show a warning, marketing site included. A separate domain for user pages (e.g. `identicuz.page`) removes that risk. Decide before many codes are printed, since codes encode the domain.

---

## 4. Site map (each page is aimed at what people search for)

Slugs use the words people search for, not our internal names ("link-in-bio", not "link-hub").

| Page | URL | Status in the product | Main search intent (to check in Search Console / a keyword tool) |
|---|---|---|---|
| Home | `/` | — | brand, "QR code link page" |
| Pricing | `/pricing` | Payments not built → waitlist | "Identicuz pricing" |
| **Link in bio** | `/link-in-bio` | Built (Link Hub) | "link in bio", "linktree alternative" |
| **Digital business card** | `/digital-business-card` | Built (Contact page, vCard) | "digital business card", "QR business card" |
| **Dynamic QR code generator** | `/qr-code-generator` | Built | "dynamic QR code", "editable QR code" |
| **QR code analytics** | `/qr-code-analytics` | Built | "track QR code scans" |
| **Playable ads** | `/playable-ads` (+ subpages below) | Not built → waitlist | "playable ads", "gamified ads", "interactive ads", "mini-game ads", "playable ads for app installs" |
| **AI mascot** | `/ai-mascot` | Not built → waitlist | "AI chatbot for website", "AI mascot" |
| **Custom pages** | `/custom-pages` | Not built → waitlist | "custom landing page builder" |
| **MCP server** | `/mcp` | Not built → waitlist | "MCP server link in bio", "build pages with Claude/ChatGPT" |
| **Usernames** | `/usernames` | Partly built | "claim username" (keep low-key until selling exists). Also: company names are protected and a company claims its own ("Verified company name: $10,000 one-time", `plans/protected-names.md`); usernames are 3–30 letters, numbers, hyphens or underscores. Terms need a "Protected names" section. |
| Use cases | `/for/restaurants`, `/for/creators`, `/for/musicians`, `/for/events`, `/for/real-estate`, `/for/small-business`, `/for/freelancers`, `/for/portfolios` | Built (one per studio template) | "QR code menu", "QR code for real estate signs"… |
| Demo | `/demo` | Built (embed) | — |
| About, Contact | `/about`, `/contact` | — | — |
| Legal | `/privacy`, `/terms` | Needed before payments | — |
| Later: guides | `/guides/<slug>` (MDX) | — | "what are playable ads", "how dynamic QR codes work", "vCard vs digital business card" |
| Later: comparisons | `/vs/linktree`, `/vs/beacons` | — | "Linktree vs …" (facts only, dated) |

### 4.1 Playable ads (the feature you most want to rank for)

**What it is:** an Abundance feature, and **the last one to be built** in the studio. The website pages can launch long before, as "Coming soon" with a waitlist. A person, brand or company puts a **playable ad on their public page**: a mini-game or an interactive scenario that gamifies the ad. When the player finishes (or at any moment), a call to action sends them where the brand wants:
- **download the mobile app:** one smart link that opens the App Store on iPhone and Google Play on Android
- **the brand's website**
- **checkout or a product page**, possibly with a reward earned in the game (ties in with the discount mini-games in `ai_mascot(not_started).md` §9; the server decides the prize, never the game)

**How the website explains it** (needs no promises beyond that description):
1. **Pick a game or scenario**: e.g. tap-to-catch, spin and win, a quiz, choose-your-path story, find-the-product.
2. **Brand it**: logo, colours, product images, the message.
3. **Set the goal**: app install, website visit or checkout.
4. **Put it on your page**: it plays on the public page, and the page's QR code brings people from print straight into the game.
5. **Measure it**: plays, completions, CTA clicks. The studio already tracks QR vs link visits; playable-ad events extend that.

**Pages**
- `/playable-ads` — the feature page.
  - Starts with the direct answer: "A playable ad is a short mini-game that lets people try a brand or app before they act, then sends them to download, visit or buy."
  - Then: who it's for (app makers, consumer brands, shops, events, creators with sponsors), the 5 steps above, CTA goals, a comparison table, "Included in Abundance", FAQ, waitlist.
  - The comparison table sets playable ads against video ads and static banners on what the viewer does, how long they engage, and how you measure it. It states no industry numbers unless they're sourced and dated.
- `/playable-ads/examples` — 3–4 **live demo games** built by us for fictional brands (an app install, a café promo, a shop discount, an event). They run in the browser, so visitors play them right there. These pages are what people share and link to.
- `/guides/what-are-playable-ads` — a neutral explainer: the definition, how playable ads started in mobile game advertising, why they work, how to measure them, and where Identicuz fits. Explainers like this are what AI answers cite most.
- Later, one page per goal if Search Console shows demand: `/playable-ads/app-installs`, `/playable-ads/ecommerce`.

**Before the examples ship:** the demo games are real code, so build them as small self-contained web games (canvas/DOM) in the website repo under `src/games/`. When the studio feature is built, these become its first templates, so the work isn't thrown away.

---

## 5. Pricing

| | **Creator** | **Pro** | **Abundance** |
|---|---|---|---|
| Monthly | **$6.99 / month** | **$12.99 / month** | **$65.99 / month** |
| Yearly (pay for 10 months, get 12) | **$69.90 / year** | **$129.90 / year** | **$659.90 / year** |
| Trial | **$1 for 7 days**, then $6.99/mo | — | — |
| Link in bio, contact pages, text QR codes | ✓ | ✓ | ✓ |
| All templates and page themes | ✓ | ✓ | ✓ |
| Dynamic QR codes, PNG + SVG | ✓ | ✓ | ✓ |
| Scan analytics + CSV export | ✓ | ✓ | ✓ |
| Username (claim one) | ✓ | ✓ | ✓ |
| **MCP server** (build pages with your own AI) | — | ✓ *coming soon* | ✓ *coming soon* |
| **Username selling** | — | ✓ *coming soon* | ✓ *coming soon* |
| **AI mascot** | — | — | ✓ *coming soon* |
| **Custom pages** | — | — | ✓ *coming soon* |
| **Playable ads** | — | — | ✓ *coming soon* |

**How the pricing page shows it**
- A **Monthly / Yearly** switch, with "2 months free" next to Yearly. The yearly cards show the yearly price and, in small type, the monthly equivalent ($5.83, $10.83, $55.00), rounded up to the cent so it never looks cheaper than it is.
- The switch's state lives in the URL (`/pricing?billing=yearly`), using TanStack Router's search params. Links and shares keep the choice, and the home pricing section and `/pricing` read the same value, so **Zustand still isn't needed** (D8).
- The trial shows only on Creator: "Try it for $1 for 7 days, then $6.99/month. Cancel anytime." With Yearly selected, it reads "Try it for $1 for 7 days, then $69.90/year". The trial can roll into either monthly or yearly, and the person picks which before checkout.
- **No free plan.** The trial is the way in, and `payments.md` takes pages offline when a subscription ends. While payments aren't live, the studio stays free, and the page says so.

**MCP by plan (decided):** on Pro, the AI edits standard pages (Link Hub, contact). It builds custom pages only on Abundance, where custom pages exist.

**Until payments ship** (after the Cloudflare move): the pricing page shows the plans and prices, marks unbuilt features "Coming soon", and every plan button says **"Join early access"** (waitlist). `SoftwareApplication`/`Offer` price markup (§7) is added only once plans can actually be bought.

---

## 6. The Demo

**Goal:** someone tries Identicuz on the website in about 15 seconds, then carries their choice into the studio.

### 6.1 How it works (D5)
- **Studio side** (small change in the `qr` repo): a new route `/embed/demo`:
  - A trimmed studio: pick Link Hub or Contact → a template → a theme → edit the title, with a live phone preview and a live QR code.
  - It reuses the studio's own pieces (`TEMPLATES`, `PRESET_LIST`, `linksDraftFromTemplate`, `ThemeScope`, `LinkHubContent`, `composeQrSvg`), so it can never drift from the real app.
  - **No login, no saving, no cookies, no analytics writes.**
  - The route sets its own CSP, `frame-ancestors https://identicuz.com https://staging.identicuz.com`, and **skips the `x-frame-options: DENY` header**. Today `src/start.ts` sets that header on every response, so it needs a per-route exception.
  - A "Make it yours" button opens `STUDIO_URL/?template=<id>&preset=<id>` in the top window; the studio starts a new draft from it.
- **Website side:** a `Demo` section on the home page and a `/demo` page:
  - It looks like Wello's section 6: a centred title, "Pick. Style. **Scan.**", on the radial gradient.
  - In the middle is a phone frame that shows a **static poster image** with "Try it live". The iframe loads only when the visitor clicks (or when the section scrolls into view on desktop). That keeps the page fast, and crawlers see the poster and the text around it.
  - Under it: three numbered steps written out as text (for SEO and for screen readers).
- **The demo QR code** points to a **real demo page per template**, saved once from an admin library (`/l/<id>`), so a phone scan opens something real. Keep those pages up for good, because people will print them.
- **Fallback if the iframe is blocked:** a short looping video of the real studio, recorded from the app.

### 6.2 Where it sits
- **Home:** it replaces Wello's section 6 ("Screenshots").
- **Service pages:** a smaller version, pre-set to that service (e.g. `/digital-business-card` opens the demo on Contact).

---

## 7. SEO and AI-answer visibility

### 7.1 Technical
- **Every page prerendered** to HTML, one H1, real heading order, a unique `<title>` and meta description, `rel=canonical`, Open Graph and Twitter tags, an OG image per page (designed, 1200×630).
- **`sitemap.xml` generated at build** from the route list, with `lastmod`. **`robots.txt`** points to it.
- **JSON-LD** structured data from one helper:
  - `Organization` + `WebSite` (home)
  - `SoftwareApplication` (home, service pages; `Offer` prices only once plans can be bought)
  - `SoftwareApplication` feature list on `/playable-ads` (it's a product feature, not an agency service)
  - `FAQPage` (every page with a FAQ)
  - `BreadcrumbList` (pages deeper than one level)
- **Speed:** aim for green Core Web Vitals on phones.
  - Montserrat is self-hosted and only the 600 weight is preloaded.
  - Images are AVIF/WebP with set sizes and lazy loading, except the hero.
  - No third-party scripts. **Cloudflare Web Analytics** is cookieless, so there's no consent banner, which matches the studio's no-cookies promise.
- **`/llms.txt`**: a plain-text summary of what Identicuz is, its plans and its key pages, for AI tools that read it.
- **Search Console and Bing Webmaster Tools** verified on day one. Bing matters because ChatGPT's search draws on it. Submit the sitemap to both, and turn on **Crawler Hints / IndexNow** in Cloudflare.
- **Check Cloudflare's AI crawler setting on the new zone.** Cloudflare can block AI crawlers by default on new domains.
  - Allow the bots that search and cite pages: `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot`, `Bingbot`.
  - Googlebot covers Google AI Overviews.
  - Decide separately whether to allow the training bots (`GPTBot`, `ClaudeBot`, `Google-Extended`). They don't affect AI Overviews.

### 7.2 Content that gets cited
Each service page follows the same order:
1. **A direct answer first.** A 40–60 word definition under the H1 ("A digital business card is…"). AI answers lift text like this.
2. **Facts with numbers**, true to the product: 9 themes, PNG + SVG, "visits counted without cookies", prices.
3. **A comparison table** where it helps (Identicuz vs a printed card; dynamic vs static QR codes).
4. **6–10 page-specific FAQs.** Real questions, short answers, marked up as `FAQPage`.
5. **"Last updated" date** on every service and guide page.
6. **Internal links:** every service links to its use cases, its plan on `/pricing`, and its guide.
7. **No keyword stuffing, no made-up stats or reviews.**

Do keyword research **before writing copy**: Search Console after launch, plus Ahrefs/Semrush or Google Keyword Planner now. The intents in §4 are starting guesses, not measured volumes.

---

## 8. Project build

### 8.1 Repo layout (`identicuz-site`)
```
src/
  routes/
    __root.tsx                 html shell, fonts, nav, footer, default meta
    index.tsx                  Home
    pricing.tsx  demo.tsx  about.tsx  contact.tsx  privacy.tsx  terms.tsx
    link-in-bio.tsx  digital-business-card.tsx  qr-code-generator.tsx  qr-code-analytics.tsx
    ai-mascot.tsx  custom-pages.tsx  mcp.tsx  usernames.tsx
    playable-ads/index.tsx  playable-ads/examples.tsx
    for/$audience.tsx          one template, data from content/use-cases.ts
  games/                       the playable-ad demo games (§4.1), self-contained, lazy-loaded per example
    api/waitlist.ts            POST: Turnstile check → D1 row (server route, not prerendered)
  content/                     every word on the site, typed: home.ts, pricing.ts, services/*.ts, use-cases.ts, faq.ts
  brand.ts                     NAME = "Identicuz", STUDIO_URL, SITE_URL, social links
  seo/                         head() helper, JSON-LD builders, sitemap generator
  components/
    ui/                        pill-button, heading (+ orange accent line), heading-badge, cell, big-number,
                               arrow-pill, carousel, float, parallax, accordion, tabs, wordmark, coming-soon-badge
    sections/                  nav, hero, file-cards, about, bento, slider, demo, tabs-showcase, pricing-table,
                               stories, cta, faq, footer, waitlist-form
    templates/                 ServicePage, UseCasePage: put the sections together from content files
  styles.css                   Tailwind v4 + tokens
public/                        images, og/*, llms.txt, favicon
wrangler.jsonc                 routes, D1 binding, TURNSTILE secret, vars (STUDIO_URL)
```

### 8.2 Styling (Tailwind v4)
- `@fontsource/montserrat` (400/500/600/700, latin + latin-ext), self-hosted.
- Wello's tokens become theme variables. This is its own project, so there's no namespacing to fight:
  ```css
  @theme {
    --font-sans: "Montserrat", ui-sans-serif, system-ui, sans-serif;
    --color-orange: #ff6f00;  --color-lime: #e2ff82;
    --color-ink: #000;        --color-paper: #fff;
    --color-line: #0003;      --color-glass: #ffffffb8;  --color-grey: #e6e6e6;
    --radius-s: 11px; --radius-m: 30px; --radius-l: 42px; --radius-pill: 50px;
    --text-h1: clamp(40px, 3.6vw + 18px, 69px);
    --text-h2: clamp(32px, 3.4vw + 14px, 64px);
    --text-h3: clamp(20px, 1.2vw + 14px, 32px);
    --text-big: clamp(64px, 6vw + 24px, 110px);
  }
  ```
  `clamp()` replaces Wello's hard jump from 64px to 32px, which looks oversized between 480 and 990px.
- **Contrast:** white on `#ff6f00` is about 2.9:1. That's fine for large headings, not for body text. Orange cells use black body text, or a darker orange (about `#c25400`) when the text must be white.

### 8.3 Interactions without heavy libraries

| Wello | Ours |
|---|---|
| Sticky stacking cards | CSS `position: sticky` (top 165px, 120px on phones) |
| GSAP parallax | `motion` springs on mouse move, same depth × strength; off on touch screens and with reduced motion |
| Floating decorations | CSS keyframes; off with reduced motion |
| Webflow slider | CSS scroll-snap + arrow pill (`scrollBy`); swipe on phones |
| Tabs, FAQ | Radix Tabs / Accordion (keyboard-accessible); Accordion animates its height |
| Pill button | CSS only |
| Mobile menu | `useState`, focus trap, Esc closes |

### 8.4 Waitlist
- One form component for every "Join early access" button (pricing, unbuilt features).
- On `/playable-ads` it asks two optional extras: company name, and what you'd promote (mobile app · website · shop/checkout). That tells you which goal to build first.
- `POST /api/waitlist` → check **Cloudflare Turnstile** → insert a row in **D1** (`email, plan_interest, billing, page, promote_goal, company, created_at, consent`).
- **Email consent** is an unticked checkbox (GDPR). Use double opt-in once Resend's domain is verified on `identicuz.com`.
- When payments launch, export the list and invite people by plan.

### 8.5 Home page, section by section (Wello → Identicuz)
Copy is a first draft for layout; to be polished after keyword research.

| # | Wello | Identicuz |
|---|---|---|
| 0 | Nav | **Features ▾** (Link in bio · Digital business card · QR codes · Analytics · Playable ads · AI mascot) · **Pricing** · **Demo** · **FAQ** · button **"Open the Studio"** |
| 1 | Hero | "One code. Every link. Always up to date." + "Build a link-in-bio page or a digital business card, and get a QR code you never have to reprint." Right card: a rendered phone with a themed page and its QR code |
| 2 | Sticky file-cards | "Reprinting menus every time a link changes?" · "Too many links for one bio?" · "Business cards that end up in a drawer?" → logo card **"Meet Identicuz"** |
| 3 | About | What Identicuz is; orange cells "No app to install", "No reprints" |
| 4 | Bento | Link in bio · Digital business card · Page themes · Scan analytics · Private library. Big numbers: **9** themes · **2** formats · **0** cookies on visitors' pages. Each cell links to its service page |
| 5 | Slider | "Everything you need to **share smarter**": one card per service, **including Playable ads, AI mascot, Custom pages, MCP** with "Coming soon" badges, each linking to its page |
| 6 | Screenshots → **Demo** | §6 |
| 7 | Tabs | "Made for **the way you share**": Creators · Cafés & shops · Business & events, built from the studio's templates, linking to `/for/*` |
| 8 | Testimonials → **Pricing** | The three plans as cards (Abundance highlighted, orange), "Coming soon" rows, "Join early access" buttons, link to `/pricing` |
| 9 | CTA | "Print once. Update forever." |
| 10 | FAQ | What is Identicuz? · How much does it cost? · Can I change the link after printing? · Do I need an account? · Link in bio or digital business card? · Do my visitors get tracked? · Which file should I give my printer? · Do QR codes expire? · What are playable ads? |
| 11 | Footer | Orange block, giant wordmark, links to every service and use-case page (good for internal linking), legal links |

Service pages reuse the same parts, in this order: hero (two cards) → direct answer → sticky pain cards → bento of features → how it works (3 steps) → a small demo (or examples, for playable ads) → use cases slider → "Included in…" plan card → FAQ → CTA.

---

## 9. Assets to make

| Wello asset | Identicuz replacement |
|---|---|
| Wordmark (nav, logo card, footer) | `<Wordmark />` SVG. Montserrat 700 text until the real logo exists |
| "Get WELLO" in the button | "Open" + wordmark |
| Hero photo | Rendered phone with a real page + QR code |
| File-card photos (3) | Café table with a QR menu stand · phone with a bio link · business card. Licensed stock or AI-generated |
| Chrome 3D objects | Our own chrome set: a QR finder square, a link chain, a contact card, a game controller (for playable ads), a mascot head, a star |
| Slider / CTA glass backgrounds | Generated orange/lime glass shapes |
| Icons in circles | `lucide-react` |
| OG images | One per page, same style |

Check before launch: `grep -ri wello src public` returns nothing.

---

## 10. Phases

| Phase | When | Scope | Done when |
|---|---|---|---|
| **0 · Domain** | This week | Buy `identicuz.com` on Cloudflare Registrar (lock, DNSSEC, auto-renew); set the AI-crawler setting (§7.1); verify Search Console + Bing; Turnstile site key; D1 database | DNS live, tools verified |
| **1 · Foundation** | Next | Scaffold `identicuz-site` in `LT_IMP` (TanStack Start + Vite + Tailwind v4 + Cloudflare plugin + prerender), tokens, fonts, UI parts, nav/footer, SEO helper, sitemap, deploy to a `workers.dev` preview (`noindex`) | An empty shell deploys from CI on every push |
| **2 · Home** | | All home sections with placeholder images | Matches Wello at 1440 / 1280 / 991 / 767 / 390px, side-by-side screenshots |
| **3 · Pricing + waitlist** | | `/pricing`, form, D1, Turnstile | A test signup lands in D1 |
| **4 · Service pages** | | The 4 built services, then Playable ads, AI mascot, Custom pages, MCP, Usernames as "coming soon" pages | Each has its direct answer, FAQ, JSON-LD, OG image, internal links |
| **4b · Playable-ad examples** | | 3–4 demo games in `src/games/`, `/playable-ads/examples`, the explainer guide | Each game plays on a phone and its CTA goes to the right place |
| **5 · Demo** | | `/embed/demo` in the studio (deployed to Netlify for now), demo pages per template, website section + `/demo` | A phone scan opens a real page; "Make it yours" opens the studio pre-filled |
| **6 · Use cases** | | `/for/*` pages from the templates | — |
| **7 · Motion, assets, copy** | | Parallax, floating, real images, final copy, logo | No Wello asset or text left; reduced motion respected |
| **8 · Launch** | | Lighthouse ≥ 95 on phones, cross-browser, `llms.txt`, sitemap submitted, `noindex` removed | Live on `identicuz.com` |
| **9 · After the studio moves** | After `infrastructure.md` phase 4 | Path routes for the app (§3.2), `STUDIO_URL` → `studio.identicuz.com`, `/@name` pages | Both Workers share the domain cleanly |
| **10 · Ongoing** | | Guides, playable-ads examples, comparisons; Offer prices once payments are live; flip "Coming soon" as features ship | — |

---

## 11. Other plans (updated 2026-11-03)
All plans now say Identicuz and `identicuz.com`, and use the pricing in §5:
- **`infrastructure.md`:** the website Worker, the path routes in §3.2, `rpID = identicuz.com`.
- **`payments.md`:** three tiers, yearly prices, the trial only on Creator (monthly or yearly), billing on Cloudflare instead of Netlify, migration numbers that match `infrastructure.md`.
- **`mcp.md`:** MCP is included in Pro and Abundance; custom pages through MCP only on Abundance.
- **`usernames.md`:** selling names on Pro and Abundance only; usernames at `/@name` (D4).
- **`ai_mascot(not_started).md`:** mascots, custom pages and playable ads are Abundance.
- **Later, not now:** `playable-ads.md`, the plan for the studio feature itself. Playable ads are the last feature to build.

## 12. Risks
- **Copying Wello too closely:** handled by §1.4 and the phase 7 check.
- **Promising unbuilt features:** "Coming soon" + waitlist, no prices in structured data until plans can be bought (D9).
- **Shared domain reputation:** one flagged user page can hurt the marketing site (§3.2).
- **Demo iframe:** depends on the studio being up. The poster image and video fallback keep the section useful if it's down.
- **Name change again:** `brand.ts`, `<Wordmark />` and `content/` keep it to a few files. Changing the domain later would cost the SEO built up so far, so settle the name before launch.
