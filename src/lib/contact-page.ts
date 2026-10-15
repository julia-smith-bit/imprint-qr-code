import type { ContactData } from "./creations.ts";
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
  phones: { label: string; value: string }[];
  emails: { label: string; value: string }[];
  website: string;
  address: string;
  links: { id: string; label: string; url: string }[];
  socials: PageSocial[];
  photoSrc: string | null;
  logoSrc: string | null;
};

export function contactView(data: ContactData, logoImageId: string | null): ContactView {
  return {
    name: data.name,
    org: data.org,
    pronouns: data.pronouns,
    jobTitle: data.jobTitle,
    note: data.note,
    phones: data.phones,
    emails: data.emails,
    website: data.website,
    address: data.address,
    links: data.links,
    socials: pageSocials(data.socials),
    photoSrc: data.photoImageId ? imageSrc(data.photoImageId) : null,
    logoSrc: logoImageId ? imageSrc(logoImageId) : null,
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
