import {
  LABEL_MAX,
  LINK_MAX,
  NAME_MAX,
  ORG_MAX,
  TITLE_MAX,
  cleanBio,
  cleanLabel,
  normalizeLinkUrl,
  type ContactData,
  type PageLayout,
} from "./creations.ts";

/**
 * What the studio's Link tab shows while a page is edited. It cleans text the
 * way `sanitizeLinksPage` / `sanitizeContact` do, leaves unfinished link rows
 * off and needs a name for a contact page, like the published page. Unlike
 * them it never rejects the whole page over one address that isn't valid yet,
 * so the preview keeps up while the creator types.
 */

/** A link as the preview shows it; `imageSrc` is its cover, if any. */
export type PreviewLink = { label: string; url: string; imageSrc: string | null };

export type LinksPreview = {
  title: string;
  bio: string;
  layout: PageLayout;
  logoSrc: string | null;
  links: PreviewLink[];
  /** Nothing to show yet. */
  empty: boolean;
};

export type ContactPreview = ContactData & {
  logoSrc: string | null;
  /** No name yet: a contact page needs one. */
  empty: boolean;
};

export function linksPreview(input: {
  title: string;
  bio: string;
  layout: PageLayout;
  logoSrc: string | null;
  links: readonly PreviewLink[];
}): LinksPreview {
  const title = cleanLabel(input.title).slice(0, TITLE_MAX);
  const bio = cleanBio(input.bio);
  const links: PreviewLink[] = [];
  for (const row of input.links) {
    const label = cleanLabel(row.label).slice(0, LABEL_MAX);
    const rawUrl = row.url.trim();
    if (!label || !rawUrl) continue;
    links.push({ label, url: normalizeLinkUrl(rawUrl) ?? rawUrl, imageSrc: row.imageSrc });
    if (links.length === LINK_MAX) break;
  }
  return {
    title,
    bio,
    layout: input.layout,
    logoSrc: input.logoSrc,
    links,
    empty: !title && !bio && !input.logoSrc && links.length === 0,
  };
}

export function contactPreview(input: ContactData & { logoSrc: string | null }): ContactPreview {
  const name = cleanLabel(input.name).slice(0, NAME_MAX);
  const rawWebsite = input.website.trim();
  return {
    name,
    org: cleanLabel(input.org).slice(0, ORG_MAX),
    phone: cleanLabel(input.phone),
    email: input.email.trim(),
    website: rawWebsite ? (normalizeLinkUrl(rawWebsite) ?? rawWebsite) : "",
    logoSrc: input.logoSrc,
    empty: !name,
  };
}
