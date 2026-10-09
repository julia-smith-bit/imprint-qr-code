import { imageSrc } from "@/components/public-page";
import {
  randomId,
  sanitizeContact,
  sanitizeLinksPage,
  type ContactData,
  type CreationKind,
  type ImageSource,
  type LinkItem,
  type PageLayout,
} from "@/lib/creations";
import type {
  EditableCreation,
  SaveCreationInput,
  SaveCreationResult,
} from "@/lib/creations.functions";

/** A stored image, or a new upload (data URL) waiting for the next save. */
export type ImageRef = { id: string | null; upload: string | null };

export const NO_IMAGE: ImageRef = { id: null, upload: null };

export function imagePreview(ref: ImageRef): string | null {
  return ref.upload ?? (ref.id ? imageSrc(ref.id) : null);
}

export type LinkRow = {
  key: string;
  label: string;
  url: string;
  image: ImageRef;
  imageSource: ImageSource;
  previewFor: string | null;
};

export type LinksDraft = {
  title: string;
  bio: string;
  layout: PageLayout;
  logo: ImageRef;
  links: LinkRow[];
};

export type ContactDraft = ContactData & { logo: ImageRef };

export function emptyLinkRow(): LinkRow {
  return {
    key: randomId(8),
    label: "",
    url: "",
    image: NO_IMAGE,
    imageSource: "auto",
    previewFor: null,
  };
}

export function emptyLinksDraft(): LinksDraft {
  return { title: "", bio: "", layout: "simple", logo: NO_IMAGE, links: [emptyLinkRow()] };
}

export function emptyContactDraft(): ContactDraft {
  return { name: "", org: "", phone: "", email: "", website: "", logo: NO_IMAGE };
}

export type DraftCheck =
  | { state: "empty" }
  | { state: "invalid"; error: string }
  | { state: "ready"; note: string | null };

export function checkLinksDraft(draft: LinksDraft): DraftCheck {
  const result = sanitizeLinksPage(draft);
  if (result.state !== "ready") return result;
  return {
    state: "ready",
    note: result.unfinished ? "An unfinished row is left off the page." : null,
  };
}

export function checkContactDraft(draft: ContactDraft): DraftCheck {
  const result = sanitizeContact(draft);
  return result.state === "ready" ? { state: "ready", note: null } : result;
}

function logoFields(logo: ImageRef): Pick<SaveCreationInput, "logoImageId" | "logoUpload"> {
  return logo.upload ? { logoUpload: logo.upload } : { logoImageId: logo.id };
}

export function linksRequest(id: string | null, draft: LinksDraft): SaveCreationInput {
  const coverUploads: Record<string, string> = {};
  draft.links.forEach((row, index) => {
    if (row.image.upload) coverUploads[String(index)] = row.image.upload;
  });
  return {
    id,
    kind: "links",
    layout: draft.layout,
    title: draft.title,
    bio: draft.bio,
    links: draft.links.map((row) => ({
      label: row.label,
      url: row.url,
      imageId: row.image.id,
      imageSource: row.imageSource,
      previewFor: row.previewFor,
    })),
    ...logoFields(draft.logo),
    coverUploads,
  };
}

export function contactRequest(id: string | null, draft: ContactDraft): SaveCreationInput {
  const { logo, ...contact } = draft;
  return { id, kind: "contact", contact, ...logoFields(logo) };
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
  const sanitized = sanitizeLinksPage(sent);
  const savedByKey = new Map<string, LinkItem>();
  if (sanitized.state === "ready") {
    sanitized.sources.forEach((rowIndex, position) => {
      const row = sent.links[rowIndex];
      const saved = result.links[position];
      if (row && saved) savedByKey.set(row.key, saved);
    });
  }
  const sentByKey = new Map(sent.links.map((row) => [row.key, row]));
  let changed = false;
  const links = current.links.map((row) => {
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
  if (!changed && logo === current.logo) return current;
  return { ...current, logo, links };
}

export function mergeContactResult(
  current: ContactDraft,
  sent: ContactDraft,
  result: SaveCreationResult,
): ContactDraft {
  const logo = settleLogo(current.logo, sent.logo, result.logoImageId);
  return logo === current.logo ? current : { ...current, logo };
}

export function draftsFromCreation(creation: EditableCreation):
  | { kind: "links"; draft: LinksDraft }
  | { kind: "contact"; draft: ContactDraft } {
  const logo: ImageRef = { id: creation.logoImageId, upload: null };
  if (creation.kind === "links") {
    return {
      kind: "links",
      draft: {
        title: creation.title,
        bio: creation.data.bio,
        layout: creation.layout,
        logo,
        links: creation.data.links.map((link) => ({
          key: randomId(8),
          label: link.label,
          url: link.url,
          image: { id: link.imageId, upload: null },
          imageSource: link.imageSource,
          previewFor: link.previewFor,
        })),
      },
    };
  }
  return { kind: "contact", draft: { ...creation.data, logo } };
}

export type CreationKindOf<K> = K extends "links" ? LinksDraft : ContactDraft;
export type { CreationKind };
