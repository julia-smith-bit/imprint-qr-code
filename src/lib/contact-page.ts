import type { ImageCrop } from "./crop.ts";
import type { ContactData, PageLayout } from "./creations.ts";
import { imageSrc } from "./images.ts";
import { pageSocials, type PageSocial } from "./link-hub.ts";

/**
 * A contact page as it draws itself, from stored data (the public page) or
 * a draft (the studio preview). Pure, so both render the same thing.
 */
export type ContactView = {
  name: string;
  org: string;
  pronouns: string;
  jobTitle: string;
  note: string;
  /** `tel`: the number to dial (E.164), when it could be read. `country`: for its flag. */
  phones: { label: string; value: string; tel?: string; country?: string }[];
  emails: { label: string; value: string }[];
  website: string;
  /** The website's cover (bento), if one was found. */
  websiteImageSrc: string | null;
  websiteCrop?: ImageCrop;
  websiteRatio?: number;
  address: string;
  links: {
    id: string;
    label: string;
    url: string;
    imageSrc: string | null;
    crop?: ImageCrop;
    ratio?: number;
  }[];
  socials: PageSocial[];
  photoSrc: string | null;
  /** The portrait's visible area and ratio, when one was chosen. */
  photoCrop?: ImageCrop;
  photoRatio?: number;
  logoSrc: string | null;
  /** List rows or a bento grid. */
  layout: PageLayout;
};

export function contactView(
  data: ContactData,
  logoImageId: string | null,
  layout: PageLayout = "simple",
): ContactView {
  return {
    name: data.name,
    org: data.org,
    pronouns: data.pronouns,
    jobTitle: data.jobTitle,
    note: data.note,
    phones: data.phones,
    emails: data.emails,
    website: data.website,
    websiteImageSrc: data.websiteImageId ? imageSrc(data.websiteImageId) : null,
    ...(data.websiteImageId && data.websiteCrop
      ? { websiteCrop: data.websiteCrop, websiteRatio: data.websiteRatio }
      : {}),
    address: data.address,
    links: data.links.map(({ id, label, url, imageId, crop, ratio }) => ({
      id,
      label,
      url,
      imageSrc: imageId ? imageSrc(imageId) : null,
      ...(imageId && crop ? { crop, ratio } : {}),
    })),
    socials: pageSocials(data.socials),
    photoSrc: data.photoImageId ? imageSrc(data.photoImageId) : null,
    ...(data.photoImageId && data.photoCrop
      ? { photoCrop: data.photoCrop, photoRatio: data.photoRatio }
      : {}),
    logoSrc: logoImageId ? imageSrc(logoImageId) : null,
    layout: layout === "bento" ? "bento" : "simple",
  };
}

const LABEL_NAMES: Record<string, string> = {
  mobile: "Mobile",
  work: "Work",
  home: "Home",
  other: "Other",
};

/** "Call" for a single number; "Call · Work" when there are several. */
export function contactRowLabel(verb: string, label: string, many: boolean): string {
  return many ? `${verb} · ${LABEL_NAMES[label] ?? label}` : verb;
}
