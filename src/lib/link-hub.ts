import type { ImageCrop } from "./crop.ts";
import type { PageItem } from "./creations.ts";
import { visibleItems } from "./page-view.ts";
import { imageSrc } from "./images.ts";
import { socialLabel, socialUrl, type SocialPlatform, type SocialProfile } from "./socials.ts";

/**
 * A Link Hub as its page draws it, from stored data (the public page) or from
 * a draft (the studio preview). Pure, so both render the same thing.
 */

/** A link as a Link Hub shows it; `imageSrc` is its cover, if any. */
export type PageLink = {
  id: string;
  label: string;
  url: string;
  imageSrc: string | null;
  featured?: boolean;
  /** The cover's visible area and ratio, when one was chosen. */
  crop?: ImageCrop;
  ratio?: number;
};

/** One thing on a Link Hub, in order: a link, a section header, or a short text. */
export type PageBlock =
  | ({ kind: "link" } & PageLink)
  | { kind: "header"; id: string; text: string }
  | { kind: "text"; id: string; text: string };

/** A social profile as the icon row shows it. */
export type PageSocial = { id: string; platform: SocialPlatform; url: string; label: string };

/** Stored items into blocks; a header with nothing under it is left out. */
export function pageBlocks(items: readonly PageItem[]): PageBlock[] {
  return visibleItems(items).map((item) =>
    item.type === "link"
      ? {
          kind: "link",
          id: item.id,
          label: item.label,
          url: item.url,
          imageSrc: item.imageId ? imageSrc(item.imageId) : null,
          featured: item.featured,
          ...(item.imageId && item.crop && item.ratio
            ? { crop: item.crop, ratio: item.ratio }
            : {}),
        }
      : { kind: item.type, id: item.id, text: item.text },
  );
}

export function pageSocials(socials: readonly SocialProfile[]): PageSocial[] {
  return socials.map((profile) => ({
    id: profile.id,
    platform: profile.platform,
    url: socialUrl(profile),
    label: socialLabel(profile),
  }));
}
