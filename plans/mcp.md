# Identicuz MCP: let people's own AI build and run their pages

## Context

You want people's own AI (Claude, ChatGPT, Cursor and others) to connect to Identicuz once their account exists, and then build their public pages for them. The AI should do everything a person can do by hand in the studio. It should also build richer custom pages, while keeping Identicuz safe, on-brand and paid for.

**Decisions you made in this session**
- **Custom pages:** launch with building blocks styled only through Identicuz's design tokens, plus an allowlist of embeds. Later, add sandboxed AI-written widgets. **Custom pages are an Abundance feature** (`plans/payments.md` §5.1).
- **Money (updated 2026-11-03):** MCP is **included in the Pro ($12.99/mo) and Abundance ($65.99/mo) plans**. It's no longer a separate add-on, and Creator ($6.99/mo) doesn't include it. On Pro, the AI works on standard pages (Link Hub, contact); building custom pages through MCP needs Abundance.
- **Timing:** built after the move to Cloudflare and billing (`plans/infrastructure.md`, `plans/payments.md`). Phase A can still start earlier.
- **Publishing:** AI edits go to a draft. The AI can publish only if the user granted that permission when connecting, and every publish can be undone.

**What the code looks like today (checked on `main` at `4c25ae5`)**
- Only two kinds of page exist: Link Hub (`links`) and contact (`contact`).
- A Link Hub has just three block types: link, header and text (`src/lib/creations.ts`).
- Validation is done by hand-written pure sanitizers shared by the studio, server and read path: `sanitizeLinksPage`, `sanitizeContact` and `sanitizeTheme`. `zod@4` is installed but unused.
- Themes (`src/lib/theme.ts`):
  - 9 presets, 7 font pairs, plus enums for corners, cards and backdrop
  - only validated hex colours or fixed words reach CSS
  - contrast is enforced (4.5:1 for text, 3:1 for UI)
- Saving (`saveCreation` in `src/lib/creations.functions.ts`):
  - needs a cookie session and `assertSameOrigin`
  - rate limits `save` 90/min and `saveDaily` 1000/day
  - optimistic `baseRevision` check
  - images arrive as data URLs; images no longer referenced are deleted after every save
- Pages have **no draft, publish or version history**. A save goes live at once.
- There is **no API token, bearer or OAuth path** to user data. A dormant Better Auth scaffold in `src/lib/auth/` isn't wired in and isn't used here.
- `/@username` and `/h/<code>` aren't built yet (`plans/usernames.md`).
- The CSP (`src/start.ts`) has no `frame-src`, so there's no embed story yet.
- No AI code exists.

**The one competitor found:** Lnk.Bio has an official MCP server that manages links, themes and socials. Linktree, Beacons and Carrd don't appear to have one. So "an AI can update my link page" is already table stakes. Our edge has to come from what's below.

---

## 1. Product shape: what makes Identicuz stand out

1. **What the AI builds stays editable by hand.** Every AI page uses the same block model as the studio, so the user can open it and tweak it themselves. AI builders that output raw code can't offer that.
2. **The design system is guaranteed.** The AI picks blocks, variants and tokens, and the server enforces contrast, limits and safe URLs. An AI can't make an ugly, inaccessible or broken page.
3. **Safe for printed QR codes.**
   - Drafts by default, with a preview link.
   - Publishing needs a separate permission.
   - Every publish is a version you can restore in one tap.
   - The publish result summarises risky changes, e.g. "2 links now point to a new domain".
4. **Live preview inside the chat (MCP Apps).** In Claude or ChatGPT, the page renders inside the conversation with **Publish** and **Discard** buttons. Clients without MCP Apps get a signed preview URL instead.
5. **QR-native.** "Make me a QR for my café table" returns PNG or SVG in the page's own theme colours, through the existing `/api/qr` logic.
6. **A loop from analytics to improvements.** The AI reads page stats (`getCreationStats` and `getCreationInsights`) and proposes changes, e.g. "your Spotify link gets 60% of clicks, feature it?".
7. **Pages that other AIs can read.** Published pages carry JSON-LD and an `llms.txt`-style summary, so a visitor's AI can read the page correctly. It's cheap to build and nobody else does it.
8. **Connections are visible and revocable.** Each AI connection has its own scopes, appears in the Security panel with when it was last used, sends an email alert when made, and is cut automatically by "sign out every device".
9. **Distribution.** Get listed in the Claude connectors directory and the ChatGPT apps directory. They're a channel for new users, not just a feature.

---

## 2. Architecture

```
AI client (Claude / ChatGPT / Cursor / VS Code / Claude Code)
   │  Streamable HTTP + OAuth 2.1 (PKCE)
   ▼
studio.identicuz.com/mcp ── same Cloudflare Worker as the app (plans/infrastructure.md)
   │  OAuthProvider wrapper (@cloudflare/workers-oauth-provider, KV for grants and tokens)
   │    /.well-known/oauth-protected-resource, /.well-known/oauth-authorization-server
   │    /oauth/authorize  → TanStack route: unlocked session + passcode step-up + consent
   │    /oauth/token, /oauth/register (DCR kept for older clients; CIMD preferred)
   ▼
MCP handler (createMcpHandler from `agents/mcp`, stateless, no Durable Object)
   │  checks per call: scope → plan includes MCP → quota → page ownership
   ▼
src/lib/pages/service.server.ts  ← also called by saveCreation (one code path for studio and AI)
   ▼
Postgres via Hyperdrive (creations, creation_drafts, creation_versions, mcp_calls, images)
```

**Why it's built this way**
- **One Worker, on the studio host.** The consent screen needs the `__Host-` studio cookie, and the MCP code reuses `db.ts`, the sanitizers and entitlements directly.
- **Use the maintained Cloudflare OAuth library, not home-grown OAuth.**
  - It implements the current MCP authorization spec (2026-07-28): protected resource metadata (RFC 9728), PKCE, CIMD, and DCR as a fallback.
  - A 2026 study found an OAuth flaw in every one of 119 MCP servers it could test. This is not code to write ourselves.
- **Stateless MCP.** Nothing is held per session, so plain Workers scale it and nothing pins traffic to one place.
- **It depends on the Cloudflare cutover** (infra phase 4) and on billing (payments phase 3). Phase A below doesn't, and can start now.
- **The DB request scope matters.** The MCP handler runs outside TanStack's middleware, so it must open and close its own per-request `pg` Client, the same way as infra §4.3.

**Auth details**
- Grants are keyed on `library_id`, never on username or passcode.
- The `props` stored with a grant are `{ libraryId, scopes, clientName }`.
- Access tokens last 1 hour. Refresh tokens last 30 days and rotate on use.
- `lockAllDevices`, `replacePasscode`, `recoverWithKey` and email recovery revoke **all** grants for the library (`OAuthHelpers.listUserGrants` / `revokeGrant`).
- An admin suspension or account deletion also revokes all grants.
- Connecting an AI requires a passcode step-up (`requireStepUp`), because it gives write access.
  - It logs a `security_events` entry `ai_connected` and calls `alertOwner`.
  - Disconnecting logs `ai_disconnected`.
  - An AI publish logs `ai_published`.
- **Scopes** (the consent screen shows checkboxes, with publish **off** by default):

| Scope | Allows |
|---|---|
| `pages:read` | list and read pages, drafts, versions, design guide |
| `pages:write` | create pages, edit drafts, add images |
| `pages:publish` | publish drafts, restore versions |
| `stats:read` | analytics |

- **Never exposed to MCP:** passcode, recovery key, email, username claim or release, company-name requests and anything on `/admin`, billing, security settings, account deletion, and page deletion (v1).

---

## 3. Tools, resources and prompts (MCP surface v1)

**Design rule:** a few coarse tools, each with a long, example-rich description.
- Errors are structured: `{ code, path, message, fix }`, so the AI can correct itself.
- Every write takes `base_revision` and returns the new revision, plus warnings (e.g. "accent darkened to meet contrast").
- Tool annotations are set: reads get `readOnlyHint`, and publish and restore are marked.

| Tool | Scope | Notes |
|---|---|---|
| `get_account` | read | username, plan, entitlements, today's quota left, page list, and `verified_org` for a verified company (`plans/protected-names.md`) |
| `get_design_guide` | read | block catalog, themes, fonts, limits, writing tips. Generated from the block registry (§4). Also exposed as a resource, because many clients ignore resources. |
| `list_pages` / `get_page` | read | `get_page` returns published content, the draft if any, revision and preview URL |
| `create_page` | write | `kind`, optional `template` (reuses `LINK_HUB_TEMPLATES` / `CONTACT_TEMPLATES`), optional content. Starts **unpublished**. |
| `edit_draft` | write | either `document` (full replace) or `operations[]` (`add_block`, `update_block`, `move_block`, `remove_block`, `set_theme`, `set_profile`). Runs the same sanitizers in save mode. |
| `add_image` | write | from a URL (SSRF-guarded fetch, reusing the link-preview guards) or base64. Sniffed, stripped of metadata, size-capped (`src/lib/images.ts`). Purpose: logo, cover, banner, photo or block. |
| `suggest_link_details` | write | title and image for a URL, through `fetchLinkPreview` |
| `preview_page` | read | signed 30-minute `noindex` draft URL, plus the MCP Apps UI resource (§1.4) |
| `publish_page` | publish | needs `base_revision`. Snapshots a version and returns a change summary (links added or removed, new domains). |
| `discard_draft`, `list_versions`, `restore_version` | write / publish | restoring publishes, so it needs the publish scope |
| `get_qr` | read | PNG or SVG as image content, theme-coloured, through the existing QR module |
| `get_page_stats` | stats | wraps `getCreationStats` / `getCreationInsights` |

**Prompts** (slash commands in clients)
- `build-my-page`: interview the user, then build a draft
- `restyle-page`
- `weekly-review`: look at the stats, then suggest changes

**Prompt-injection guards**
- Content returned to the AI is fenced as data.
- Publishing is a separate scope, and the change summary flags new domains.
- Every saved link goes through the Google Web Risk check already planned in infra §7.3.

---

## 4. The page model: from 3 blocks to a block registry

This is what makes "custom pages" possible without letting the design fall apart.

**Block registry** `src/lib/blocks/registry.ts`. Each block type is defined **once**, with:
- a zod schema (zod 4 is already installed; `z.toJSONSchema` feeds the MCP tool schemas)
- limits and the entitlement flag
- a sanitizer that wraps the shared text and URL helpers (`clipGraphemes`, `normalizeLinkUrl`)
- the public renderer (`src/components/public-page.tsx`)
- the studio editor component
- an AI description with one example (feeds `get_design_guide`)

**Rule: a block ships only when all four parts land together** (validator, renderer, studio editor, MCP schema). That's what keeps AI-built pages editable by hand.

**Block types, in waves**

| Wave | Blocks |
|---|---|
| Today | link, header, text, socials, profile |
| Wave 1 | button, image, gallery, divider/spacer, FAQ, feature list, testimonial, countdown, card group (a single nesting level) |
| Wave 2: embeds | YouTube, Vimeo, Spotify, SoundCloud, Apple Music, Calendly, Cal.com, Google Maps, Typeform, Substack, Stripe Payment Link / Shopify buy button (as buttons) |

**Embed rules**
- Matched by URL pattern, then rewritten to the provider's official embed URL. An embed never takes an arbitrary `src`.
- Click-to-load facade, for privacy and speed.
- Rendered in an `<iframe sandbox>` with only the flags that provider needs.
- `frame-src` is allowlisted per page, only on pages that contain embeds (`src/start.ts`).

**Styling**
- The AI controls only the theme (`ThemeSettings`) plus per-section `tone` (default / surface / accent / inverse), `spacing` (sm / md / lg) and `align`.
- No raw CSS, ever.
- Custom palettes go through `resolveTheme`'s contrast enforcement, behind the existing `customColors` entitlement.

**Storage**
- `serializeLinksData` moves to `v:3` (a block list with optional sections).
- `parseLinksData` keeps reading v2.
- A v2 page is upgraded the first time it's saved.
- `entitlements.ts` gains per-block limits.

**Later (Phase E): sandboxed custom widgets (Abundance).** The AI writes HTML, CSS and JS for one widget block.
- **Where it's served:**
  - stored as a bundle in R2
  - served from a separate registrable domain, e.g. `identicuzusercontent.com`, so it can never touch identicuz.com cookies or reputation
  - framed with `sandbox="allow-scripts"` (no same-origin)
  - strict CSP: `connect-src` none or an allowlist, no forms, no top navigation
- **What it can do:** size capped. Auto-height through a small postMessage protocol.
- **Checks:** scanned (Web Risk on URLs, heuristics for credential forms), with a report button.
- **Later still:** dynamic integration blocks (latest YouTube video, Substack posts, Shopify products) via allowlisted server-side fetchers refreshed by a Cron Trigger. Multi-page sites (`/@username/<slug>`).

---

## 5. Drafts, publish and versions (the safety net; useful even without AI)

**New migrations** (after billing 0013 and admin 0014, so starting at 0015)
- `creations.published boolean not null default true`. Existing pages stay live; pages the AI creates start `false`.
- `creation_drafts`:
  - `creation_id PK`
  - `base_revision`, `title`, `layout`, `data`, `theme`
  - `author` ('studio' | 'ai'), `client_name`
  - `updated_at`
  - one pending draft per page
- `creation_versions`:
  - `(creation_id, revision) PK`
  - `title`, `layout`, `data`, `theme`
  - `author`, `client_name`, `created_at`
  - keep the last 50 per page; a cron job prunes the rest
- `mcp_calls`:
  - `id`, `library_id`, `client_id`, `tool`, `ok`, `error_code`, `ms`, `at`
  - kept 90 days
  - feeds the usage panel, quotas and future metered pricing
- `security_events` CHECK gains `ai_connected`, `ai_disconnected`, `ai_published`

**Behaviour**
- The studio's Save keeps meaning "publish now", so today's UX doesn't change. Each save now also writes a version.
- If an AI draft exists, the studio shows a banner: *"Claude prepared changes"* → Preview · Publish · Open in editor · Discard. "Open in editor" loads the draft into the existing draft state (`draftsFromCreation`).
- If the page is published elsewhere after a draft was made, the draft becomes stale. `publish_page` returns `CONFLICT` and tells the AI to re-read the page. This reuses `CONFLICT_MESSAGE` semantics.
- Unpublished pages return 404 publicly (`getPublicCreation`), and are never cached.
- **Image cleanup gotcha:** today `saveCreation` deletes images no longer referenced. It must now keep any image referenced by the draft or by a retained version, or restoring a version would show broken images.

---

## 6. Money: MCP is part of Pro and Abundance

**Pricing** (`plans/payments.md` §5.1)
- **Creator** ($6.99/mo): no MCP.
- **Pro** ($12.99/mo, $129.90/yr): MCP for standard pages (Link Hub, contact): read, draft, publish, versions, stats.
- **Abundance** ($65.99/mo, $659.90/yr): MCP plus custom pages, the AI mascot tools (`plans/ai_mascot(not_started).md` §11) and, later, sandboxed widgets.
- No separate subscription item. The plan itself is the gate.
- **The $1 Creator trial doesn't include MCP.** Upgrading to Pro during the trial ends the trial and starts the paid plan (`plans/payments.md` §5.2), so the trial can't be used to try MCP.

**Entitlements** (`src/lib/entitlements.ts`, built from `src/lib/plans.ts`)
- add `aiBuilder: boolean` (Pro, Abundance), `aiCustomPages: boolean` (Abundance), `aiWritesPerDay`, `aiImagesPerDay`, `aiPublishesPerDay`
- `entitlementsFor` reads the subscription's plan (payments §5 already makes it async)

**Fair-use caps even when paid** (these stop runaway agent loops)

| Calls | Cap |
|---|---|
| burst | 60 calls/min |
| writes | 300/day |
| image imports | 50/day |
| publishes | 30/day |
| new pages | 10/day |

- Enforced with the existing `enforceLimit`, using new `DB_LIMITS` keys per library, plus a Cloudflare rate-limit rule on `/mcp` per IP.
- A tool that hits a cap returns a structured `QUOTA` error that includes the reset time.

**Lapse and downgrades**
- If the plan lapses, or is downgraded below Pro, **grants are kept**.
- Every tool then returns `PLAN_REQUIRED` with the studio link to upgrade or resubscribe, and works again the moment the plan allows it.
- Downgrading from Abundance to Pro keeps MCP, but custom-page tools return `PLAN_REQUIRED`.

**Conversion moment**
- The consent screen checks the plan.
- On Creator, it offers "Upgrade to Pro" (with the prorated amount) through a Stripe subscription update, then finishes the connection.

**Usage panel** in the studio: calls today, what changed, and which assistant made each change, from `mcp_calls`.

**x402 / Stripe MPP: not at launch.**
- Our users' AI runs on their own Claude or ChatGPT plan, and almost none of them have an agent wallet.
- Charging per call in stablecoins would add friction and tax and accounting work, for revenue the Pro and Abundance plans already capture.
- `mcp_calls` already records the data, so metered pricing (Stripe Meters) or MPP can be added later without schema changes.
- **Revisit for "agent-native" one-off sales,** e.g. an autonomous agent buying a single QR page with no account. Stripe's MPP (launched 2026-03) fits better there than x402, because Stripe is already the processor.

---

## 7. Phases

| # | What | Depends on |
|---|---|---|
| A | **Foundation, can start now on Netlify.** `src/lib/pages/service.server.ts` extracted from `saveCreation` (takes `libraryId` + actor, with no cookie or same-origin logic). Block registry scaffolding for the existing 3 blocks. The migration in §5. Versions + restore + "published" flag in the studio. Image cleanup made aware of drafts and versions. | — |
| B | **MCP core.** OAuth wrapper + consent route + Connected-assistants list in the Security panel. Tools from §3 except the MCP Apps UI. Plan gate (Pro, Abundance) + entitlements + quotas + `mcp_calls`. Studio AI-draft banner. "Connect your AI" help page per client. Tested on staging. | Cloudflare cutover (infra 4), billing core (payments 3), A |
| C | **Wave 1 blocks** (each lands in all four places) + MCP Apps in-chat preview with Publish/Discard + prompts + agent-readable pages (JSON-LD, `llms.txt`) | B |
| D | **Wave 2 embeds** + per-page `frame-src` CSP + `add_image` from URL with resizing (Cloudflare Images binding, or reject oversize; open decision) + directory listings | C |
| E | **Abundance:** sandboxed widgets on a separate domain, dynamic integration blocks, multi-page sites | D |

**Changes to the other plans** (made when each phase starts)
- `plans/infrastructure.md`: `OAUTH_KV` binding per environment; `/mcp` and `/oauth/*` firewall rate rules; the MCP handler sets up its own DB request scope; `src/server.ts` wraps the app with `OAuthProvider`.
- `plans/payments.md`: the `aiBuilder` / `aiCustomPages` entitlement fields (the plans and prices are already there, §5.1).
- `plans/usernames.md`: deletion and suspension revoke all grants.

**Critical files**
- `src/lib/creations.functions.ts`: `saveCreation` becomes a thin wrapper over the service
- `src/lib/creations.ts`
- `src/lib/theme.ts`
- `src/lib/templates.ts`
- `src/lib/entitlements.ts`
- `src/lib/images.ts`
- `src/lib/link-preview.server.ts`
- `src/lib/step-up.server.ts`
- `src/lib/security-events.server.ts`
- `src/lib/rate-limit.ts`
- `src/lib/analytics.functions.ts`
- `src/components/public-page.tsx`
- `src/components/studio/drafts.ts`
- `src/components/qr-generator.tsx`
- `src/start.ts`
- New:
  - `src/lib/pages/service.server.ts`
  - `src/lib/blocks/registry.ts`
  - `src/lib/mcp/{server,tools,errors,quota}.ts`
  - `src/routes/oauth.authorize.tsx`
  - `src/components/studio/connected-assistants.tsx`
  - `src/components/studio/ai-draft-banner.tsx`

**Reuse**
- `sanitizeLinksPage`, `sanitizeContact`, `sanitizeTheme`, `resolveTheme`
- `clipGraphemes`, `normalizeLinkUrl`, `sanitizeSocials`
- `insertImage`, `sniffImageMime`, `stripImageMetadata`
- `fetchLinkPreview`, `isBlockedAddress`
- `requireStepUp`, `logSecurityEvent`, `alertOwner`
- `enforceLimit` / `DB_LIMITS`, `withTransaction`
- template lists; the QR export module

---

## 8. Open decisions

1. ~~Add-on price, and whether the $1 trial includes AI.~~ **Decided:** MCP is included in Pro and Abundance; the Creator trial doesn't include it.
2. **MCP URL:** `studio.identicuz.com/mcp` (recommended, simplest) or a branded `mcp.identicuz.com` alias.
3. **Oversize images:** resize them with the Cloudflare Images binding (costs per transform), or reject them and ask the AI for a smaller one.
4. **AI page deletion:** recommended never in v1. Deletion stays in the studio.
5. **New blocks:** extend the Link Hub, or add a third page kind for "custom pages". **Reopened:** custom pages are now Abundance-only, so a separate `custom` page kind is the cleaner gate. Creator and Pro Link Hubs stay as they are, and a downgrade affects whole custom pages, not single blocks inside a Link Hub (`plans/payments.md` §5.2: 14-day grace, three warnings, then offline, unless turned into a Link Hub). The "turn into a Link Hub" conversion needs a mapping from custom blocks back to the three Link Hub blocks. Recommendation: a third page kind that reuses the block registry.

---

## Verification

**Unit tests** (`node:test`; add each file to the list in `package.json`)
- the service layer: create, draft, publish, conflict, restore, unpublished returns 404
- the registry: every block's zod schema matches its sanitizer, and every block has a renderer, editor and description
- image cleanup keeps images used by drafts and versions
- quota and error mapping

**Integration** (PGLite, or a Postgres container in CI)
- OAuth: PKCE required, wrong redirect refused, revoked grant refused
- a token stops working after `lockAllDevices`
- the publish scope is enforced
- `PLAN_REQUIRED` on Creator, after a lapse, and for custom-page tools on Pro
- `QUOTA` at the caps
- every call is logged in `mcp_calls`

**Manual MCP checks**
- MCP Inspector against `wrangler dev`
- then against staging, with:
  - Claude.ai custom connector
  - Claude Code (`claude mcp add --transport http`)
  - ChatGPT developer mode
  - Cursor

**End-to-end script:**
1. Connect with step-up and see the alert.
2. Ask "build my café page".
3. A draft appears in the studio banner.
4. Preview it in the chat.
5. Publish (refused without the scope, works with it).
6. Restore the previous version.
7. Revoke the connection, and the next call fails.

**Playwright (Edge channel):** the consent screen, the AI-draft banner, version restore, and the Connected-assistants panel, on mobile and desktop, with before/after screenshots.

**Security:** an Aikido scan and `/security-review` on the OAuth and MCP code before go-live.

**Sources** (checked 2026-10-30)
- [Cloudflare: charge for MCP tools with x402](https://developers.cloudflare.com/agents/x402/charge-for-mcp-tools/)
- [Cloudflare: MCP authorization](https://developers.cloudflare.com/agents/model-context-protocol/authorization)
- [workers-oauth-provider](https://github.com/cloudflare/workers-oauth-provider/)
- [MCP Apps, SEP-1865](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp)
- [MCP Apps repo (ext-apps)](https://github.com/modelcontextprotocol/ext-apps)
- [Stripe: Machine Payments Protocol](https://stripe.com/it/blog/machine-payments-protocol)
- [Stripe: usage-based billing meters](https://docs.stripe.com/billing/subscriptions/usage-based/meters/create)
- [Lnk.Bio MCP listing](https://www.getdrio.com/mcp/bio-lnk-lnkbio)
- [MCP authorization spec 2026-07-28 changes](https://ssojet.com/blog/mcp-authorization-spec-2026-07-28-what-changed)
