import { imageSrc } from "@/components/public-page";
import {
  ITEM_ID_LENGTH,
  randomId,
  sanitizeContact,
  sanitizeLinksPage,
  type ContactInput,
  type CreationKind,
  type EmailLabel,
  type ImageSource,
  type ItemDraft,
  type PhoneLabel,
  type LinkItem,
  type PageLayout,
  type SocialsPosition,
} from "@/lib/creations";
import type { SocialPlatform } from "@/lib/socials";
import type {
  EditableCreation,
  SaveCreationInput,
  SaveCreationResult,
} from "@/lib/creations.functions";
import type { ContactTemplate, Hint, LinkHubTemplate } from "@/lib/templates";
import {
  BANNER_FOCUS_DEFAULT,
  DEFAULT_THEME,
  sanitizeTheme,
  type BannerDisplay,
  type BannerFade,
  type BannerFocus,
  type BannerHeight,
  type BannerSettings,
  type BannerTint,
  type ThemeSettings,
} from "@/lib/theme";

/** A stored image, or a new upload (data URL) waiting for the next save. */
export type ImageRef = { id: string | null; upload: string | null };

export const NO_IMAGE: ImageRef = { id: null, upload: null };

export function imagePreview(ref: ImageRef): string | null {
  return ref.upload ?? (ref.id ? imageSrc(ref.id) : null);
}

/** The page photo and how it shows; its stored id travels in the theme on save. */
export type BannerDraft = {
  image: ImageRef;
  focus: BannerFocus;
  /** The photo's width over its height, once known. */
  ratio: number | null;
  display: BannerDisplay;
  height: BannerHeight;
  fade: BannerFade;
  tint: BannerTint;
  blur: boolean;
};

/** No photo, with the default settings ready for when one is added. */
export const NO_BANNER: BannerDraft = {
  image: NO_IMAGE,
  focus: BANNER_FOCUS_DEFAULT,
  ratio: null,
  display: "banner",
  height: "medium",
  fade: "soft",
  tint: "light",
  blur: false,
};

/** The photo's display settings, as the theme stores them (defaults dropped there). */
function bannerStyle(banner: BannerDraft): Omit<BannerSettings, "imageId"> {
  return {
    focus: banner.focus,
    ...(banner.ratio ? { ratio: banner.ratio } : {}),
    display: banner.display,
    height: banner.height,
    fade: banner.fade,
    tint: banner.tint,
    blur: banner.blur,
  };
}

/** Style settings every page draft carries (the theme minus its banner). */
export type StyleDraft = { theme: ThemeSettings; banner: BannerDraft };

function emptyStyle(): StyleDraft {
  return { theme: { ...DEFAULT_THEME }, banner: NO_BANNER };
}

export type ItemType = "link" | "header" | "text";

/**
 * One row of a Link Hub draft. Links use label/url/cover/featured; headers and
 * text blocks use `text`. `key` is the item's stable id once saved.
 */
export type ItemRow = {
  key: string;
  type: ItemType;
  label: string;
  url: string;
  image: ImageRef;
  imageSource: ImageSource;
  previewFor: string | null;
  featured: boolean;
  text: string;
  /** A template's suggestion, shown as placeholders until the row is filled. */
  hint?: Hint;
};

/** A social profile as typed: checked on save and in the preview. */
export type SocialRow = { key: string; platform: SocialPlatform; value: string };

export type LinksDraft = StyleDraft & {
  title: string;
  bio: string;
  layout: PageLayout;
  logo: ImageRef;
  items: ItemRow[];
  socials: SocialRow[];
  socialsAt: SocialsPosition;
};

export type PhoneRow = { key: string; label: PhoneLabel; value: string };
export type EmailRow = { key: string; label: EmailLabel; value: string };
export type ContactLinkRow = { key: string; label: string; url: string; hint?: Hint };

export type ContactDraft = StyleDraft & {
  name: string;
  org: string;
  pronouns: string;
  jobTitle: string;
  website: string;
  address: string;
  note: string;
  phones: PhoneRow[];
  emails: EmailRow[];
  links: ContactLinkRow[];
  socials: SocialRow[];
  logo: ImageRef;
  photo: ImageRef;
  /** A template's suggestions for fields left empty (placeholders only). */
  hints?: ContactTemplate["hints"];
};

/**
 * A blank link row. The first row of a new draft gets a fixed key: the studio
 * renders on the server too, and a random key there and another in the
 * browser would make the two disagree (a hydration mismatch).
 */
export function emptyLinkRow(key = randomId(ITEM_ID_LENGTH)): ItemRow {
  return {
    key,
    type: "link",
    label: "",
    url: "",
    image: NO_IMAGE,
    imageSource: "auto",
    previewFor: null,
    featured: false,
    text: "",
  };
}

/** A blank section header or text block. */
export function emptyTextRow(type: "header" | "text"): ItemRow {
  return { ...emptyLinkRow(), type };
}

export function emptySocialRow(platform: SocialPlatform = "instagram"): SocialRow {
  return { key: randomId(ITEM_ID_LENGTH), platform, value: "" };
}

export function emptyLinksDraft(): LinksDraft {
  return {
    title: "",
    bio: "",
    layout: "simple",
    logo: NO_IMAGE,
    items: [emptyLinkRow("first000")],
    socials: [],
    socialsAt: "top",
    ...emptyStyle(),
  };
}

export function emptyPhoneRow(key = randomId(ITEM_ID_LENGTH)): PhoneRow {
  return { key, label: "mobile", value: "" };
}

export function emptyEmailRow(key = randomId(ITEM_ID_LENGTH)): EmailRow {
  return { key, label: "work", value: "" };
}

export function emptyContactLinkRow(): ContactLinkRow {
  return { key: randomId(ITEM_ID_LENGTH), label: "", url: "" };
}

export function emptyContactDraft(): ContactDraft {
  return {
    name: "",
    org: "",
    pronouns: "",
    jobTitle: "",
    website: "",
    address: "",
    note: "",
    // Fixed keys for the first rows, like the first link row (server render).
    phones: [emptyPhoneRow("phone001")],
    emails: [emptyEmailRow("email001")],
    links: [],
    socials: [],
    logo: NO_IMAGE,
    photo: NO_IMAGE,
    ...emptyStyle(),
  };
}

/**
 * A new Link Hub from a template: its theme and outline. Headers are real
 * text; links, texts and profiles start empty with the template's
 * suggestions as placeholders, so nothing publishes until filled in.
 */
export function linksDraftFromTemplate(template: LinkHubTemplate): LinksDraft {
  const items = template.items.map((item, index): ItemRow => {
    // Fixed first key, like a blank draft (the studio also renders on the server).
    const row = index === 0 ? emptyLinkRow("first000") : emptyLinkRow();
    if (item.type === "header") return { ...row, type: "header", text: item.text };
    if (item.type === "text") return { ...row, type: "text", hint: item.hint };
    return { ...row, featured: item.featured === true, hint: item.hint };
  });
  return {
    ...emptyLinksDraft(),
    layout: template.layout,
    items,
    socials: template.socials.map((platform) => emptySocialRow(platform)),
    socialsAt: template.socialsAt,
    theme: sanitizeTheme({ v: 1, preset: template.preset }),
  };
}

export function contactDraftFromTemplate(template: ContactTemplate): ContactDraft {
  const blank = emptyContactDraft();
  return {
    ...blank,
    phones: template.phones.map((label, index) => ({
      ...emptyPhoneRow(index === 0 ? "phone001" : undefined),
      label,
    })),
    emails: template.emails.map((label, index) => ({
      ...emptyEmailRow(index === 0 ? "email001" : undefined),
      label,
    })),
    links: template.links.map((hint) => ({ ...emptyContactLinkRow(), hint })),
    socials: template.socials.map((platform) => emptySocialRow(platform)),
    hints: template.hints,
    theme: sanitizeTheme({ v: 1, preset: template.preset }),
  };
}

/** Nothing typed yet (choosing a template won't lose anything). */
export function isBlankLinksDraft(draft: LinksDraft): boolean {
  return (
    !draft.title.trim() &&
    !draft.bio.trim() &&
    !draft.logo.id &&
    !draft.logo.upload &&
    !draft.banner.image.id &&
    !draft.banner.image.upload &&
    draft.items.every((row) => !row.label.trim() && !row.url.trim() && !row.text.trim()) &&
    draft.socials.every((row) => !row.value.trim())
  );
}

export function isBlankContactDraft(draft: ContactDraft): boolean {
  return (
    [
      draft.name,
      draft.org,
      draft.pronouns,
      draft.jobTitle,
      draft.website,
      draft.address,
      draft.note,
    ].every((value) => !value.trim()) &&
    !draft.logo.id &&
    !draft.logo.upload &&
    !draft.photo.id &&
    !draft.photo.upload &&
    !draft.banner.image.id &&
    !draft.banner.image.upload &&
    draft.phones.every((row) => !row.value.trim()) &&
    draft.emails.every((row) => !row.value.trim()) &&
    draft.links.every((row) => !row.label.trim() && !row.url.trim()) &&
    draft.socials.every((row) => !row.value.trim())
  );
}

/** The contact draft as the page's sanitizer reads it (the same rules as on save). */
function contactInput(draft: ContactDraft): ContactInput {
  return {
    name: draft.name,
    org: draft.org,
    pronouns: draft.pronouns,
    jobTitle: draft.jobTitle,
    website: draft.website,
    address: draft.address,
    note: draft.note,
    phones: draft.phones.map(({ label, value }) => ({ label, value })),
    emails: draft.emails.map(({ label, value }) => ({ label, value })),
    links: draft.links.map((row) => ({ id: row.key, label: row.label, url: row.url })),
    socials: draft.socials.map((row) => ({
      id: row.key,
      platform: row.platform,
      value: row.value,
    })),
    photoImageId: draft.photo.upload ? null : draft.photo.id,
  };
}

export type DraftCheck =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  | { state: "ready"; note: string | null };

/** The draft as the page's sanitizer reads it (the same rules as on save). */
function linksInput(draft: LinksDraft) {
  return {
    title: draft.title,
    bio: draft.bio,
    items: draft.items.map((row): ItemDraft =>
      row.type === "link"
        ? {
            type: "link",
            id: row.key,
            label: row.label,
            url: row.url,
            imageId: row.image.id,
            imageSource: row.imageSource,
            previewFor: row.previewFor,
            featured: row.featured,
          }
        : { type: row.type, id: row.key, text: row.text },
    ),
    socials: draft.socials.map((row) => ({
      id: row.key,
      platform: row.platform,
      value: row.value,
    })),
    socialsAt: draft.socialsAt,
  };
}

export function checkLinksDraft(draft: LinksDraft): DraftCheck {
  const result = sanitizeLinksPage(linksInput(draft));
  if (result.state !== "ready") return result;
  return {
    state: "ready",
    note: result.unfinished ? "An unfinished row is left off the page." : null,
  };
}

export function checkContactDraft(draft: ContactDraft): DraftCheck {
  const result = sanitizeContact(contactInput(draft));
  return result.state === "ready" ? { state: "ready", note: null } : result;
}

function logoFields(logo: ImageRef): Pick<SaveCreationInput, "logoImageId" | "logoUpload"> {
  return logo.upload ? { logoUpload: logo.upload } : { logoImageId: logo.id };
}

/** The theme, with the banner's stored id in it or its new upload beside it. */
function styleFields({
  theme,
  banner,
}: StyleDraft): Pick<SaveCreationInput, "theme" | "bannerUpload" | "bannerStyle"> {
  const { banner: _stored, ...rest } = theme;
  if (banner.image.upload) {
    return { theme: rest, bannerUpload: banner.image.upload, bannerStyle: bannerStyle(banner) };
  }
  return {
    theme: banner.image.id
      ? { ...rest, banner: { imageId: banner.image.id, ...bannerStyle(banner) } }
      : rest,
  };
}

export function linksRequest(id: string | null, draft: LinksDraft): SaveCreationInput {
  const coverUploads: Record<string, string> = {};
  draft.items.forEach((row, index) => {
    if (row.type === "link" && row.image.upload) coverUploads[String(index)] = row.image.upload;
  });
  const input = linksInput(draft);
  return {
    id,
    kind: "links",
    layout: draft.layout,
    title: input.title,
    bio: input.bio,
    items: input.items,
    socials: input.socials,
    socialsAt: input.socialsAt,
    ...logoFields(draft.logo),
    coverUploads,
    ...styleFields(draft),
  };
}

export function contactRequest(id: string | null, draft: ContactDraft): SaveCreationInput {
  return {
    id,
    kind: "contact",
    contact: contactInput(draft),
    ...(draft.photo.upload ? { photoUpload: draft.photo.upload } : {}),
    ...logoFields(draft.logo),
    ...styleFields(draft),
  };
}

/**
 * What a save would send, as one comparable string: equal signatures mean
 * nothing to save. Uploads (data URLs, up to hundreds of KB) are shortened to
 * a fingerprint; after a save they settle into stored ids anyway.
 */
export function draftSignature<D>(
  draft: D,
  request: (id: string | null, draft: D) => SaveCreationInput,
): string {
  return JSON.stringify(request(null, draft), (_key, value: unknown) =>
    typeof value === "string" && value.startsWith("data:")
      ? `upload:${value.length}:${value.slice(-24)}`
      : value,
  );
}

function sameRef(a: ImageRef, b: ImageRef): boolean {
  return a.id === b.id && a.upload === b.upload;
}

/** After a save, swap sent uploads for stored ids unless the user moved on. */
function settleLogo(current: ImageRef, sent: ImageRef, savedId: string | null): ImageRef {
  if (!sameRef(current, sent)) return current;
  const next = { id: savedId, upload: null };
  return sameRef(current, next) ? current : next;
}

export function mergeLinksResult(
  current: LinksDraft,
  sent: LinksDraft,
  result: SaveCreationResult,
): LinksDraft {
  const sanitized = sanitizeLinksPage(linksInput(sent));
  const savedByKey = new Map<string, LinkItem>();
  if (sanitized.state === "ready") {
    sanitized.sources.forEach((rowIndex, position) => {
      const row = sent.items[rowIndex];
      const saved = result.links[position];
      if (row && saved) savedByKey.set(row.key, saved);
    });
  }
  const sentByKey = new Map(sent.items.map((row) => [row.key, row]));
  let changed = false;
  const items = current.items.map((row) => {
    if (row.type !== "link") return row;
    const saved = savedByKey.get(row.key);
    const before = sentByKey.get(row.key);
    // Only settle rows whose address and image are unchanged since sending.
    if (
      !saved ||
      !before ||
      before.url !== row.url ||
      before.imageSource !== row.imageSource ||
      !sameRef(before.image, row.image)
    ) {
      return row;
    }
    const image = { id: saved.imageId, upload: null };
    if (
      sameRef(row.image, image) &&
      row.imageSource === saved.imageSource &&
      row.previewFor === saved.previewFor
    ) {
      return row;
    }
    changed = true;
    return { ...row, image, imageSource: saved.imageSource, previewFor: saved.previewFor };
  });
  const logo = settleLogo(current.logo, sent.logo, result.logoImageId);
  const banner = settleBanner(current.banner, sent.banner, result.bannerImageId);
  if (!changed && logo === current.logo && banner === current.banner) return current;
  return { ...current, logo, banner, items };
}

/** A sent banner upload becomes its stored id (focus stays the creator's). */
function settleBanner(
  current: BannerDraft,
  sent: BannerDraft,
  savedId: string | null,
): BannerDraft {
  const image = settleLogo(current.image, sent.image, savedId);
  return image === current.image ? current : { ...current, image };
}

export function mergeContactResult(
  current: ContactDraft,
  sent: ContactDraft,
  result: SaveCreationResult,
): ContactDraft {
  const logo = settleLogo(current.logo, sent.logo, result.logoImageId);
  const banner = settleBanner(current.banner, sent.banner, result.bannerImageId);
  const photo = settleLogo(current.photo, sent.photo, result.photoImageId);
  return logo === current.logo && banner === current.banner && photo === current.photo
    ? current
    : { ...current, logo, banner, photo };
}

function styleFromCreation(creation: EditableCreation): StyleDraft {
  const { banner, ...theme } = creation.theme;
  return {
    theme,
    banner: banner
      ? {
          image: { id: banner.imageId, upload: null },
          focus: banner.focus,
          ratio: banner.ratio ?? null,
          display: banner.display ?? "banner",
          height: banner.height ?? "medium",
          fade: banner.fade ?? "soft",
          tint: banner.tint ?? "light",
          blur: banner.blur === true,
        }
      : NO_BANNER,
  };
}

export function draftsFromCreation(
  creation: EditableCreation,
): { kind: "links"; draft: LinksDraft } | { kind: "contact"; draft: ContactDraft } {
  const logo: ImageRef = { id: creation.logoImageId, upload: null };
  const style = styleFromCreation(creation);
  if (creation.kind === "links") {
    // Rows keep the items' stored ids, so analytics follows them across edits.
    const rows = creation.data.items.map((item): ItemRow =>
      item.type === "link"
        ? {
            ...emptyLinkRow(item.id),
            label: item.label,
            url: item.url,
            image: { id: item.imageId, upload: null },
            imageSource: item.imageSource,
            previewFor: item.previewFor,
            featured: item.featured,
          }
        : { ...emptyLinkRow(item.id), type: item.type, text: item.text },
    );
    return {
      kind: "links",
      draft: {
        title: creation.title,
        bio: creation.data.bio,
        layout: creation.layout,
        logo,
        // A page with only profiles still opens with a blank link row.
        items: rows.length > 0 ? rows : [emptyLinkRow()],
        socials: creation.data.socials.map((profile) => ({
          key: profile.id,
          platform: profile.platform,
          value: profile.value,
        })),
        socialsAt: creation.data.socialsAt,
        ...style,
      },
    };
  }
  const contact = creation.data;
  return {
    kind: "contact",
    draft: {
      name: contact.name,
      org: contact.org,
      pronouns: contact.pronouns,
      jobTitle: contact.jobTitle,
      website: contact.website,
      address: contact.address,
      note: contact.note,
      // Always one phone and one email row to type into.
      phones:
        contact.phones.length > 0
          ? contact.phones.map((phone) => ({ ...emptyPhoneRow(), ...phone }))
          : [emptyPhoneRow()],
      emails:
        contact.emails.length > 0
          ? contact.emails.map((email) => ({ ...emptyEmailRow(), ...email }))
          : [emptyEmailRow()],
      links: contact.links.map((link) => ({ key: link.id, label: link.label, url: link.url })),
      socials: contact.socials.map((profile) => ({
        key: profile.id,
        platform: profile.platform,
        value: profile.value,
      })),
      logo,
      photo: { id: contact.photoImageId, upload: null },
      ...style,
    },
  };
}

export type CreationKindOf<K> = K extends "links" ? LinksDraft : ContactDraft;
export type { CreationKind };
