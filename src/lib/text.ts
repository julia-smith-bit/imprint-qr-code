/**
 * Text as people see it. An emoji like 👨‍👩‍👧‍👦 is one character on screen but
 * 11 UTF-16 code units (what `.length`, `.slice` and `maxLength` count), so
 * limits here count graphemes, and cuts never land inside one.
 */

let segmenter: Intl.Segmenter | null | undefined;

function graphemeSegmenter(): Intl.Segmenter | null {
  if (segmenter === undefined) {
    segmenter =
      typeof Intl !== "undefined" && "Segmenter" in Intl
        ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
        : null;
  }
  return segmenter;
}

/** The text split into what reads as single characters. */
export function graphemes(value: string): string[] {
  const seg = graphemeSegmenter();
  if (!seg) return Array.from(value);
  return Array.from(seg.segment(value), (part) => part.segment);
}

/** How many characters a person would count. */
export function graphemeCount(value: string): number {
  // Plain ASCII (most text) needs no segmenting.
  if (/^[\x20-\x7E\n]*$/.test(value)) return value.length;
  return graphemes(value).length;
}

/**
 * Code units allowed per grapheme. Generous enough for the longest emoji
 * (a subdivision flag is 14 units, a family 11), small enough that a field can't carry
 * kilobytes of stacked combining marks.
 */
export const UNITS_PER_GRAPHEME = 16;

/** At most `max` characters, never cutting an emoji or accent in half. */
export function clipGraphemes(value: string, max: number): string {
  if (value.length <= max) return value;
  const parts = graphemes(value);
  let out = parts.length > max ? parts.slice(0, max).join("") : value;
  const units = max * UNITS_PER_GRAPHEME;
  if (out.length > units) {
    // A backstop for abuse: drop whole graphemes until it fits.
    let kept = "";
    for (const part of parts) {
      if (kept.length + part.length > units) break;
      kept += part;
    }
    out = kept;
  }
  return out;
}

/** Lone surrogates (half an emoji) would be stored as U+FFFD, so drop them. */
export function wellFormed(value: string): string {
  return value.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "",
  );
}

/** One canonical form (NFC), so the same text is always stored the same way. */
export function normalizeText(value: string): string {
  return wellFormed(value).normalize("NFC");
}

/**
 * The next value for a field limited to `max` characters as people count
 * them (an emoji is one). Typing past the limit is ignored; a paste that
 * doesn't fit is cut short, never in the middle of an emoji.
 */
export function limitText(current: string, next: string, max: number): string {
  if (graphemeCount(next) <= max) return next;
  return graphemeCount(current) >= max ? current : clipGraphemes(next, max);
}
