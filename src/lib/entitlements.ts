/**
 * What a creator's plan allows: the one place page styling and content limits
 * are gated. Every account gets FREE today; when paid plans exist,
 * `entitlementsFor` reads the subscription and nothing else changes.
 *
 * Choices a plan doesn't allow are kept in storage but ignored when a page is
 * shown, so a lapsed plan falls back to the theme's own look (never a broken
 * page) and renewing brings the creator's choices back.
 */
export type Entitlements = {
  /** Own background, text, card and accent colors (presets are always allowed). */
  customColors: boolean;
  /** Every font pair (otherwise only the preset's own). */
  allFonts: boolean;
  /** A photo across the top of the page. */
  banner: boolean;
  /** The photo behind the whole page (otherwise it shows as the banner). */
  pagePhoto: boolean;
  /** Hide "Powered by Identicuz" (the privacy line and report link always stay). */
  hideBranding: boolean;
  maxLinks: number;
  maxHeaders: number;
  maxTextBlocks: number;
  maxSocials: number;
  maxFeatured: number;
  /** Contact page extras: phones, emails, extra links. */
  maxPhones: number;
  maxEmails: number;
  maxContactLinks: number;
};

export const FREE_ENTITLEMENTS: Entitlements = {
  customColors: true,
  allFonts: true,
  banner: true,
  pagePhoto: true,
  hideBranding: false,
  maxLinks: 12,
  maxHeaders: 6,
  maxTextBlocks: 4,
  maxSocials: 12,
  maxFeatured: 1,
  maxPhones: 3,
  maxEmails: 3,
  maxContactLinks: 3,
};

/** Today every account is on the free plan. */
export function entitlementsFor(_libraryId: string | null): Entitlements {
  return FREE_ENTITLEMENTS;
}
