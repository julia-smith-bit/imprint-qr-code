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

/**
 * Lone surrogates (half an emoji) would be stored as U+FFFD, so drop them.
 * Matched pairs first, so no lookbehind is needed (Safari before 16.4 can't
 * parse one, and public pages load this file too).
 */
export function wellFormed(value: string): string {
  return value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, (match) =>
    match.length === 2 ? match : "",
  );
}

/** One canonical form (NFC), so the same text is always stored the same way. */
export function normalizeText(value: string): string {
  return wellFormed(value).normalize("NFC");
}

/**
 * The next value for a field limited to `max` characters as people count
 * them (an emoji is one). Typing past the limit is ignored; a paste that
 * doesn't fit is cut short, never in the middle of an emoji, and the text
 * around it stays. An edit that shortens the text always goes through, so a
 * field already over the limit can still be fixed.
 */
export function limitText(current: string, next: string, max: number): string {
  if (graphemeCount(next) <= max) return next;
  const before = graphemes(current);
  const after = graphemes(next);
  if (after.length < before.length) return next;
  // What the edit kept on either side; only what was typed or pasted is cut.
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) {
    start += 1;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end += 1;
  }
  const room = max - start - end;
  if (room <= 0) return current;
  return [
    ...after.slice(0, start),
    ...after.slice(start, after.length - end).slice(0, room),
    ...after.slice(after.length - end),
  ].join("");
}
