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

/** A page id, as /l/<id> and /c/<id> use (16 lowercase letters and digits). */
export function isCreationId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9]{16}$/.test(value);
}
