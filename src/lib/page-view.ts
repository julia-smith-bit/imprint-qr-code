/**
 * The few page helpers the public pages need, apart from creations.ts: that
 * module validates and formats (with libphonenumber's data for phones), which
 * a visitor scanning a code should never download. creations.ts re-exports
 * these, so the studio and the server import them from either place.
 */
import type { PageItem, PageLayout } from "./creations.ts";

/** "example.com" for "https://www.example.com/page". */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * Items as a page shows them: a section header only appears when something
 * follows it before the next header, so an emptied section disappears.
 */
export function visibleItems(items: readonly PageItem[]): PageItem[] {
  return items.filter((item, index) => {
    if (item.type !== "header") return true;
    const next = items[index + 1];
    return next !== undefined && next.type !== "header";
  });
}

/** A maps search for the address (a plain link: nothing loads from a map service). */
export function mapsUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.replace(/\n/g, ", "))}`;
}

export function isPageLayout(value: unknown): value is PageLayout {
  return value === "simple" || value === "visual" || value === "bento";
}

// ---------- ids: the one place their shape is defined (creations.ts makes them)

/** The characters ids are made of. */
export const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
/** A page's id, as /l/<id> and /c/<id> use. */
export const CREATION_ID_LENGTH = 16;
/** Items on a page (links, headers, text, social profiles) are named by 8 characters. */
export const ITEM_ID_LENGTH = 8;

const CREATION_ID = new RegExp(`^[a-z0-9]{${CREATION_ID_LENGTH}}$`);
const ITEM_ID = new RegExp(`^[a-z0-9]{${ITEM_ID_LENGTH}}$`);

export function isCreationId(value: unknown): value is string {
  return typeof value === "string" && CREATION_ID.test(value);
}

export function isItemId(value: unknown): value is string {
  return typeof value === "string" && ITEM_ID.test(value);
}
