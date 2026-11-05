import type { ContactView } from "./contact-page.ts";
import type { ImageCrop } from "./crop.ts";
import {
  ADDRESS_MAX,
  HEADER_MAX,
  JOB_TITLE_MAX,
  LABEL_MAX,
  LINK_MAX,
  NAME_MAX,
  NOTE_MAX,
  ORG_MAX,
  PRONOUNS_MAX,
  TEXT_BLOCK_MAX,
  TITLE_MAX,
  cleanBio,
  cleanLabel,
  cleanText,
  normalizeLinkUrl,
  type PageLayout,
  type SocialsPosition,
} from "./creations.ts";
import { FREE_ENTITLEMENTS } from "./entitlements.ts";
import type { PageBlock, PageSocial } from "./link-hub.ts";
import { cleanPhoneCountry, formatPhone } from "./phone.ts";
import { parseSocialInput, socialLabel, socialUrl, type SocialPlatform } from "./socials.ts";

/**
 * What the studio's Link tab shows while a page is edited. It cleans text the
 * way `sanitizeLinksPage` / `sanitizeContact` do, leaves unfinished link rows
 * off and needs a name for a contact page, like the published page. Unlike
 * them it never rejects the whole page over one address that isn't valid yet,
 * so the preview keeps up while the creator types.
 */

/** A link as the preview shows it; `imageSrc` is its cover, if any. */
export type PreviewLink = {
  id?: string;
  label: string;
  url: string;
  imageSrc: string | null;
  featured?: boolean;
  /** The cover's visible area and ratio, when one was chosen. */
  crop?: ImageCrop | null;
  ratio?: number | null;
};

/** A visible area with the ratio it needs, as a page view carries it (both or neither). */
function area(
  crop: ImageCrop | null | undefined,
  ratio: number | null | undefined,
): { crop?: ImageCrop; ratio?: number } {
  return crop && ratio ? { crop, ratio } : {};
}

export type PreviewItem =
  | ({ type: "link" } & PreviewLink)
  | { type: "header" | "text"; id?: string; text: string };

/** A social profile as typed in the studio (checked here, like on the page). */
export type PreviewSocial = { id?: string; platform: SocialPlatform; value: string };

export type LinksPreview = {
  title: string;
  bio: string;
  layout: PageLayout;
  logoSrc: string | null;
  links: PreviewLink[];
  /** Links, headers and texts in order, as the page draws them. */
  blocks: PageBlock[];
  socials: PageSocial[];
  socialsAt: SocialsPosition;
  /** Nothing to show yet. */
  empty: boolean;
};

export type ContactPreview = ContactView & {
  /** The first phone and email (the original single fields). */
  phone: string;
  email: string;
  /** No name yet: a contact page needs one. */
  empty: boolean;
};

const LIMITS = FREE_ENTITLEMENTS;

/** Profiles that already check out; ones still being typed wait. */
function previewSocials(rows: readonly PreviewSocial[]): PageSocial[] {
  const socials: PageSocial[] = [];
  for (const [index, social] of rows.entries()) {
    const value = parseSocialInput(social.platform, social.value);
    if (!value || socials.length === LIMITS.maxSocials) continue;
    const profile = { platform: social.platform, value };
    socials.push({
      id: social.id ?? `social${index}`,
      platform: social.platform,
      url: socialUrl(profile),
      label: socialLabel(profile),
    });
  }
  return socials;
}

export function linksPreview(input: {
  title: string;
  bio: string;
  layout: PageLayout;
  logoSrc: string | null;
  /** Links only (pages before items), or… */
  links?: readonly PreviewLink[];
  /** …links, headers and texts in order. */
  items?: readonly PreviewItem[];
  socials?: readonly PreviewSocial[];
  socialsAt?: SocialsPosition;
}): LinksPreview {
  const title = cleanLabel(input.title).slice(0, TITLE_MAX);
  const bio = cleanBio(input.bio);
  const rows: readonly PreviewItem[] =
    input.items ?? (input.links ?? []).map((link) => ({ type: "link" as const, ...link }));

  const links: PreviewLink[] = [];
  const all: PageBlock[] = [];
  let headers = 0;
  let texts = 0;
  let featured = 0;
  for (const [index, row] of rows.entries()) {
    const id = row.id ?? `row${index}`;
    if (row.type === "header" || row.type === "text") {
      const header = row.type === "header";
      const text = header
        ? cleanLabel(row.text).slice(0, HEADER_MAX)
        : cleanText(row.text, TEXT_BLOCK_MAX);
      if (!text) continue;
      const count = header ? (headers += 1) : (texts += 1);
      if (count > (header ? LIMITS.maxHeaders : LIMITS.maxTextBlocks)) continue;
      all.push({ kind: row.type, id, text });
      continue;
    }
    const draft = row as Extract<PreviewItem, { type: "link" }>;
    const label = cleanLabel(draft.label).slice(0, LABEL_MAX);
    const rawUrl = draft.url.trim();
    if (!label || !rawUrl || links.length === LINK_MAX) continue;
    const isFeatured = draft.featured === true && featured < LIMITS.maxFeatured;
    if (isFeatured) featured += 1;
    const link: PreviewLink = {
      id,
      label,
      url: normalizeLinkUrl(rawUrl) ?? rawUrl,
      imageSrc: draft.imageSrc,
      featured: isFeatured,
      ...(draft.imageSrc ? area(draft.crop, draft.ratio) : {}),
    };
    links.push(link);
    all.push({
      kind: "link",
      id,
      label,
      url: link.url,
      imageSrc: link.imageSrc,
      featured: isFeatured,
      ...(draft.imageSrc ? area(draft.crop, draft.ratio) : {}),
    });
  }
  // As on the page: a header with nothing under it isn't shown.
  const blocks = all.filter((block, index) => {
    if (block.kind !== "header") return true;
    const next = all[index + 1];
    return next !== undefined && next.kind !== "header";
  });

  const socials = previewSocials(input.socials ?? []);

  return {
    title,
    bio,
    layout: input.layout,
    logoSrc: input.logoSrc,
    links,
    blocks,
    socials,
    socialsAt: input.socialsAt === "bottom" ? "bottom" : "top",
    empty:
      !title && !bio && !input.logoSrc && links.length === 0 && socials.length === 0 && blocks.length === 0,
  };
}

/** A cover found for an address: shown only while the row still has that address. */
export type PreviewCover = {
  src: string;
  for: string;
  crop?: ImageCrop | null;
  ratio?: number | null;
};

/** The cover and its area, while it still belongs to the row's address. */
function coverFor(
  cover: PreviewCover | null | undefined,
  url: string,
): { src: string | null; crop?: ImageCrop; ratio?: number } {
  return cover && cover.for === url
    ? { src: cover.src, ...area(cover.crop, cover.ratio) }
    : { src: null };
}

export function contactPreview(input: {
  name: string;
  org: string;
  website: string;
  /** The original single fields, used when the lists aren't given. */
  phone?: string;
  email?: string;
  pronouns?: string;
  jobTitle?: string;
  note?: string;
  address?: string;
  /** `country`: the one picked beside the number (numbers without "+" are read in it). */
  phones?: readonly { label: string; value: string; country?: string }[];
  emails?: readonly { label: string; value: string }[];
  links?: readonly { id?: string; label: string; url: string; cover?: PreviewCover | null }[];
  socials?: readonly PreviewSocial[];
  logoSrc: string | null;
  photoSrc?: string | null;
  /** The portrait's visible area and ratio, when one was chosen. */
  photoArea?: { crop: ImageCrop; ratio: number } | null;
  layout?: PageLayout;
  websiteCover?: PreviewCover | null;
}): ContactPreview {
  const name = cleanLabel(input.name).slice(0, NAME_MAX);
  const rawWebsite = input.website.trim();
  // Formatted as saving formats them, so the preview shows what the page will.
  const phones = (input.phones ?? [{ label: "mobile", value: input.phone ?? "" }])
    .map((row) => {
      const given = cleanPhoneCountry("country" in row ? row.country : undefined);
      const { display, tel, country } = formatPhone(cleanLabel(row.value), given);
      return { label: row.label, value: display, ...(tel ? { tel } : {}), ...(country ? { country } : {}) };
    })
    .filter((row) => row.value)
    .slice(0, LIMITS.maxPhones);
  const emails = (input.emails ?? [{ label: "work", value: input.email ?? "" }])
    .map((row) => ({ label: row.label, value: row.value.trim() }))
    .filter((row) => row.value)
    .slice(0, LIMITS.maxEmails);
  const links: ContactView["links"] = [];
  for (const [index, row] of (input.links ?? []).entries()) {
    const label = cleanLabel(row.label).slice(0, LABEL_MAX);
    const rawUrl = row.url.trim();
    if (!label || !rawUrl || links.length === LIMITS.maxContactLinks) continue;
    const url = normalizeLinkUrl(rawUrl) ?? rawUrl;
    const cover = coverFor(row.cover, url);
    links.push({
      id: row.id ?? `link${index}`,
      label,
      url,
      imageSrc: cover.src,
      ...area(cover.crop, cover.ratio),
    });
  }
  const website = rawWebsite ? (normalizeLinkUrl(rawWebsite) ?? rawWebsite) : "";
  const websiteCover = website ? coverFor(input.websiteCover, website) : { src: null };
  return {
    name,
    org: cleanLabel(input.org).slice(0, ORG_MAX),
    pronouns: cleanLabel(input.pronouns ?? "").slice(0, PRONOUNS_MAX),
    jobTitle: cleanLabel(input.jobTitle ?? "").slice(0, JOB_TITLE_MAX),
    note: cleanText(input.note ?? "", NOTE_MAX),
    address: cleanText(input.address ?? "", ADDRESS_MAX).split("\n").filter(Boolean).slice(0, 3).join("\n"),
    phone: phones[0]?.value ?? "",
    email: emails[0]?.value ?? "",
    phones,
    emails,
    website,
    websiteImageSrc: websiteCover.src,
    ...(websiteCover.crop
      ? { websiteCrop: websiteCover.crop, websiteRatio: websiteCover.ratio }
      : {}),
    links,
    socials: previewSocials(input.socials ?? []),
    logoSrc: input.logoSrc,
    photoSrc: input.photoSrc ?? null,
    ...(input.photoSrc && input.photoArea
      ? { photoCrop: input.photoArea.crop, photoRatio: input.photoArea.ratio }
      : {}),
    layout: input.layout === "bento" ? "bento" : "simple",
    empty: !name,
  };
}
