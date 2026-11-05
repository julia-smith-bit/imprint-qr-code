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
import { sameCrop, type ImageCrop } from "@/lib/crop";
import { DEFAULT_PHONE_COUNTRY, phoneField } from "@/lib/phone";
import type {
  ContactCovers,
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
  type CropSetting,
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
  /** Without an area: which band stays in view (0 top, 100 bottom). */
  focus: BannerFocus;
  /** The visible area, shown whole (lib/crop.ts); none until the creator picks one. */
  crop: ImageCrop | null;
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
  crop: null,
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
    ...(banner.ratio && banner.crop ? { crop: banner.crop } : {}),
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
  /** The cover's visible area and ratio, once the creator picks an area. */
  crop: ImageCrop | null;
  ratio: number | null;
  /** The upload is a cover found by Find again (it stays "found automatically"). */
  found?: boolean;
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

/**
 * A phone as its field holds it: the number as typed (formatted as its
 * country writes it), and the country picked beside it. `country` is empty
 * in a new row (the server renders it too): the studio fills in the browser's guess.
 */
export type PhoneRow = { key: string; label: PhoneLabel; value: string; country: string };
export type EmailRow = { key: string; label: EmailLabel; value: string };
/** A cover found for an address (bento contact pages), and the address it is for. */
export type FoundCover = {
  imageId: string | null;
  previewFor: string | null;
  /** A cover found by Find again, waiting for the next save. */
  upload?: string | null;
  /** Its visible area and ratio, once the creator picks an area. */
  crop?: ImageCrop | null;
  ratio?: number | null;
};
export const NO_COVER: FoundCover = { imageId: null, previewFor: null };

export type ContactLinkRow = {
  key: string;
  label: string;
  url: string;
  cover?: FoundCover;
  hint?: Hint;
};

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
  /** List or bento. */
  layout: PageLayout;
  websiteCover: FoundCover;
  /** The portrait's visible area, once the creator picks one. */
  photoArea: CropSetting | null;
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
    crop: null,
    ratio: null,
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

export function emptyPhoneRow(key = randomId(ITEM_ID_LENGTH), country = ""): PhoneRow {
  return { key, label: "mobile", value: "", country };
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
    layout: "simple",
    websiteCover: NO_COVER,
    photoArea: null,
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
    websiteImageId: draft.websiteCover.imageId,
    websitePreviewFor: draft.websiteCover.previewFor,
    websiteCrop: draft.websiteCover.crop ?? undefined,
    websiteRatio: draft.websiteCover.ratio ?? undefined,
    address: draft.address,
    note: draft.note,
    phones: draft.phones.map(({ label, value, country }) => ({
      label,
      value,
      country: country || undefined,
    })),
    emails: draft.emails.map(({ label, value }) => ({ label, value })),
    links: draft.links.map((row) => ({
      id: row.key,
      label: row.label,
      url: row.url,
      imageId: row.cover?.imageId ?? null,
      previewFor: row.cover?.previewFor ?? null,
      crop: row.cover?.crop ?? undefined,
      ratio: row.cover?.ratio ?? undefined,
    })),
    socials: draft.socials.map((row) => ({
      id: row.key,
      platform: row.platform,
      value: row.value,
    })),
    photoImageId: draft.photo.upload ? null : draft.photo.id,
    photoCrop: draft.photoArea?.crop,
    photoRatio: draft.photoArea?.ratio,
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
            ...(row.crop && row.ratio ? { crop: row.crop, ratio: row.ratio } : {}),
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
  const coverFound: string[] = [];
  draft.items.forEach((row, index) => {
    if (row.type !== "link" || !row.image.upload) return;
    coverUploads[String(index)] = row.image.upload;
    if (row.found) coverFound.push(String(index));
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
    ...(coverFound.length > 0 ? { coverFound } : {}),
    ...styleFields(draft),
  };
}

/** Covers found by Find again on a contact page, by "website" or the link's id. */
function contactCoverUploads(draft: ContactDraft): Pick<SaveCreationInput, "contactCoverUploads"> {
  const uploads: Record<string, string> = {};
  if (draft.websiteCover.upload) uploads.website = draft.websiteCover.upload;
  for (const row of draft.links) {
    if (row.cover?.upload) uploads[row.key] = row.cover.upload;
  }
  return Object.keys(uploads).length > 0 ? { contactCoverUploads: uploads } : {};
}

export function contactRequest(id: string | null, draft: ContactDraft): SaveCreationInput {
  return {
    id,
    kind: "contact",
    layout: draft.layout,
    contact: contactInput(draft),
    ...(draft.photo.upload ? { photoUpload: draft.photo.upload } : {}),
    ...contactCoverUploads(draft),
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
    // Only settle rows whose address, image and area are unchanged since sending.
    if (
      !saved ||
      !before ||
      before.url !== row.url ||
      before.imageSource !== row.imageSource ||
      !sameRef(before.image, row.image) ||
      !sameCrop(before.crop, row.crop)
    ) {
      return row;
    }
    const image = { id: saved.imageId, upload: null };
    const crop = saved.crop ?? null;
    const ratio = saved.ratio ?? (crop ? row.ratio : null);
    if (
      sameRef(row.image, image) &&
      row.imageSource === saved.imageSource &&
      row.previewFor === saved.previewFor &&
      sameCrop(row.crop, crop) &&
      !row.found
    ) {
      return row;
    }
    changed = true;
    return {
      ...row,
      image,
      imageSource: saved.imageSource,
      previewFor: saved.previewFor,
      crop,
      ratio: crop ? ratio : row.ratio,
      found: false,
    };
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
  const covers = settleCovers(current, sent, result.contactCovers);
  return logo === current.logo &&
    banner === current.banner &&
    photo === current.photo &&
    covers === null
    ? current
    : { ...current, logo, banner, photo, ...covers };
}

function sameCover(a: FoundCover | undefined, b: FoundCover): boolean {
  return (
    (a?.imageId ?? null) === b.imageId &&
    (a?.previewFor ?? null) === b.previewFor &&
    !a?.upload &&
    sameCrop(a?.crop, b.crop)
  );
}

/** One saved cover onto the draft, unless the creator changed it while saving. */
function settleCover(
  current: FoundCover | undefined,
  sent: FoundCover | undefined,
  saved: FoundCover,
): FoundCover | undefined {
  if ((current?.upload ?? null) !== (sent?.upload ?? null)) return current;
  if (!sameCrop(current?.crop, sent?.crop)) return current;
  const next: FoundCover = {
    imageId: saved.imageId,
    previewFor: saved.previewFor,
    crop: saved.crop ?? null,
    ratio: saved.ratio ?? current?.ratio ?? null,
  };
  return sameCover(current, next) ? current : next;
}

/**
 * The covers the save found or kept, onto the rows they belong to. A cover
 * names the address it was found for, so one that no longer matches a row's
 * address is simply not shown (and is dropped on the next save).
 */
function settleCovers(
  current: ContactDraft,
  sent: ContactDraft,
  covers: ContactCovers | null | undefined,
): Pick<ContactDraft, "websiteCover" | "links"> | null {
  if (!covers) return null;
  const byId = new Map(covers.links.map((link) => [link.id, link]));
  const sentById = new Map(sent.links.map((row) => [row.key, row]));
  const websiteCover =
    settleCover(current.websiteCover, sent.websiteCover, covers.website) ?? NO_COVER;
  let changed = websiteCover !== current.websiteCover;
  const links = current.links.map((row) => {
    const saved = byId.get(row.key);
    if (!saved) return row;
    const cover = settleCover(row.cover, sentById.get(row.key)?.cover, saved);
    if (cover === row.cover) return row;
    changed = true;
    return { ...row, cover };
  });
  return changed ? { websiteCover, links } : null;
}

function styleFromCreation(creation: EditableCreation): StyleDraft {
  const { banner, ...theme } = creation.theme;
  return {
    theme,
    banner: banner
      ? {
          image: { id: banner.imageId, upload: null },
          focus: banner.focus,
          crop: banner.crop ?? null,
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
            crop: item.crop ?? null,
            ratio: item.ratio ?? null,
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
      // Always one phone and one email row to type into. Saved numbers go
      // back in their fields as their country writes them at home.
      phones:
        contact.phones.length > 0
          ? contact.phones.map((phone) => ({
              ...emptyPhoneRow(),
              label: phone.label,
              ...phoneField(phone, DEFAULT_PHONE_COUNTRY),
            }))
          : [emptyPhoneRow()],
      emails:
        contact.emails.length > 0
          ? contact.emails.map((email) => ({ ...emptyEmailRow(), ...email }))
          : [emptyEmailRow()],
      links: contact.links.map((link) => ({
        key: link.id,
        label: link.label,
        url: link.url,
        cover: {
          imageId: link.imageId,
          previewFor: link.previewFor,
          crop: link.crop ?? null,
          ratio: link.ratio ?? null,
        },
      })),
      socials: contact.socials.map((profile) => ({
        key: profile.id,
        platform: profile.platform,
        value: profile.value,
      })),
      logo,
      photo: { id: contact.photoImageId, upload: null },
      layout: creation.layout === "bento" ? "bento" : "simple",
      websiteCover: {
        imageId: contact.websiteImageId,
        previewFor: contact.websitePreviewFor,
        crop: contact.websiteCrop ?? null,
        ratio: contact.websiteRatio ?? null,
      },
      photoArea:
        contact.photoCrop && contact.photoRatio
          ? { crop: contact.photoCrop, ratio: contact.photoRatio }
          : null,
      ...style,
    },
  };
}

/**
 * A draft kept on this device by an earlier version of the studio: settings
 * added since then take their defaults, so an old backup still opens.
 */
export function upgradeLinksDraft(draft: LinksDraft): LinksDraft {
  return {
    ...draft,
    banner: upgradeBanner(draft.banner),
    items: draft.items.map((row) => ({ ...row, crop: row.crop ?? null, ratio: row.ratio ?? null })),
  };
}

/** Settings a studio of a few versions ago kept (position across, zoom) are dropped. */
function upgradeBanner(banner: BannerDraft): BannerDraft {
  const {
    focusX: _across,
    zoom: _zoom,
    ...rest
  } = {
    ...NO_BANNER,
    ...banner,
  } as BannerDraft & { focusX?: unknown; zoom?: unknown };
  return { ...rest, crop: rest.crop ?? null };
}

export function upgradeContactDraft(draft: ContactDraft): ContactDraft {
  return {
    ...draft,
    layout: draft.layout === "bento" ? "bento" : "simple",
    websiteCover: draft.websiteCover ?? NO_COVER,
    photoArea: draft.photoArea ?? null,
    banner: upgradeBanner(draft.banner),
  };
}

export type CreationKindOf<K> = K extends "links" ? LinksDraft : ContactDraft;
export type { CreationKind };

/** The theme with the logo's visible area set or cleared (sanitized like any theme change). */
export function withLogoArea(theme: ThemeSettings, area: CropSetting | null): ThemeSettings {
  const { logoCrop: _old, ...rest } = theme;
  return sanitizeTheme(area ? { ...rest, logoCrop: area } : rest);
}
