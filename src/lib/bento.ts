/**
 * The bento layout: links as tiles of mixed sizes on a four-column grid of
 * square cells. Pure, so the public page, the studio preview and the tests
 * draw the same grid.
 *
 * Tiles keep the creator's order and never leave a hole. Most tiles are
 * placed in groups of three, a square tile beside two short ones, with the
 * square swapping sides from group to group; the square goes to the tile
 * with a picture when the group has one there.
 */

/** What a tile asks for: `auto` tiles are arranged; the others take a full row. */
export type BentoKind = "auto" | "hero" | "full";

export type BentoInput = {
  kind: BentoKind;
  /** It has a picture (a cover or a photo) worth a large tile. */
  image: boolean;
};

/**
 * `hero` and `wide`: full width, two cells tall. `large`: 2×2.
 * `half`: two cells wide, one tall. `full`: full width, one tall.
 */
export type BentoShape = "hero" | "wide" | "large" | "half" | "full";

/** Where a tile sits: 1-based column and row, and its span. */
export type BentoTile = { shape: BentoShape; col: number; row: number; w: number; h: number };

export const BENTO_COLUMNS = 4;

export function packBento(items: readonly BentoInput[]): BentoTile[] {
  const tiles: BentoTile[] = [];
  let row = 1;
  let group = 0;
  let index = 0;

  const place = (shape: BentoShape, col: number, at: number, w: number, h: number) => {
    tiles.push({ shape, col, row: at, w, h });
  };

  while (index < items.length) {
    const item = items[index]!;
    if (item.kind === "hero") {
      place("hero", 1, row, 4, 2);
      row += 2;
      index += 1;
      continue;
    }
    if (item.kind === "full") {
      place("full", 1, row, 4, 1);
      row += 1;
      index += 1;
      continue;
    }

    // The arranged tiles up to the next full-row one.
    let end = index;
    while (end < items.length && items[end]!.kind === "auto") end += 1;
    const left = end - index;

    if (left === 1) {
      // Alone: a wide picture, or a single row.
      if (item.image) {
        place("wide", 1, row, 4, 2);
        row += 2;
      } else {
        place("full", 1, row, 4, 1);
        row += 1;
      }
      index += 1;
      continue;
    }
    if (left === 2) {
      // Two side by side: squares when either has a picture, else one short row.
      if (item.image || items[index + 1]!.image) {
        place("large", 1, row, 2, 2);
        place("large", 3, row, 2, 2);
        row += 2;
      } else {
        place("half", 1, row, 2, 1);
        place("half", 3, row, 2, 1);
        row += 1;
      }
      index += 2;
      continue;
    }

    // A group of three: the square first or last, alternating, unless only
    // the other end has a picture.
    const first = item.image;
    const last = items[index + 2]!.image;
    let squareFirst = group % 2 === 0;
    if (squareFirst && !first && last) squareFirst = false;
    else if (!squareFirst && !last && first) squareFirst = true;
    if (squareFirst) {
      place("large", 1, row, 2, 2);
      place("half", 3, row, 2, 1);
      place("half", 3, row + 1, 2, 1);
    } else {
      place("half", 1, row, 2, 1);
      place("half", 1, row + 1, 2, 1);
      place("large", 3, row, 2, 2);
    }
    row += 2;
    group += 1;
    index += 3;
  }
  return tiles;
}

/** A row of a Link Hub as the cover frame needs it: a link (with or without a cover) or text. */
export type CoverSlot =
  { key: string; kind: "link"; featured: boolean; image: boolean } | { key: string; kind: "text" };

/**
 * The shape (width over height) of the frame a link's cover shows in, for
 * the layout the page uses: the studio's visible-area editor draws it. Null
 * when the layout shows no cover for that link (a plain list row).
 */
export function coverFrameAspect(
  layout: "simple" | "visual" | "bento",
  slots: readonly CoverSlot[],
  key: string,
): number | null {
  const slot = slots.find((item) => item.key === key);
  if (!slot || slot.kind !== "link") return null;
  if (layout === "simple") return slot.featured ? 2 : null;
  if (layout === "visual") return slot.featured ? 16 / 9 : 3 / 4;
  // Bento: the tile this link gets in its run (text splits runs, as on the page).
  let run: (CoverSlot & { kind: "link" })[] = [];
  for (const item of [...slots, { key: "", kind: "text" } as CoverSlot]) {
    if (item.kind === "link") {
      run.push(item);
      continue;
    }
    const index = run.findIndex((link) => link.key === key);
    if (index >= 0) {
      const tile = packBento(
        run.map((link) => ({ kind: link.featured ? "hero" : "auto", image: link.image })),
      )[index]!;
      return BENTO_COVER_ASPECTS[tile.shape];
    }
    run = [];
  }
  return null;
}

/** Each tile's picture frame on a phone-width page (the cover's part of the tile). */
const BENTO_COVER_ASPECTS: Record<BentoShape, number> = {
  hero: 3,
  wide: 2,
  large: 1,
  half: 0.8,
  full: 1,
};
