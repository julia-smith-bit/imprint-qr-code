import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BENTO_COLUMNS,
  coverFrameAspect,
  packBento,
  type BentoInput,
  type BentoTile,
  type CoverSlot,
} from "./bento.ts";

const auto = (image = true): BentoInput => ({ kind: "auto", image });
const hero: BentoInput = { kind: "hero", image: true };
const full: BentoInput = { kind: "full", image: false };

/** Every cell from the first row to the last is covered exactly once. */
function assertGapless(tiles: readonly BentoTile[]) {
  const rows = Math.max(0, ...tiles.map((tile) => tile.row + tile.h - 1));
  const cells = new Map<string, number>();
  for (const tile of tiles) {
    assert.ok(tile.col >= 1 && tile.col + tile.w - 1 <= BENTO_COLUMNS, "inside the grid");
    for (let r = tile.row; r < tile.row + tile.h; r += 1) {
      for (let c = tile.col; c < tile.col + tile.w; c += 1) {
        const key = `${r}:${c}`;
        cells.set(key, (cells.get(key) ?? 0) + 1);
      }
    }
  }
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= BENTO_COLUMNS; c += 1) {
      assert.equal(cells.get(`${r}:${c}`), 1, `cell ${r}:${c} covered once`);
    }
  }
}

/** Tiles start in reading order: by row, then column (a tile never starts above the one before it). */
function assertReadingOrder(tiles: readonly BentoTile[]) {
  for (let i = 1; i < tiles.length; i += 1) {
    assert.ok(tiles[i]!.row >= tiles[i - 1]!.row || tiles[i]!.col > tiles[i - 1]!.col);
  }
}

describe("packBento", () => {
  it("places nothing for no links", () => {
    assert.deepEqual(packBento([]), []);
  });

  it("covers the grid without holes for every mix", () => {
    const kinds: BentoInput[] = [auto(true), auto(false), hero, full];
    // Every sequence of up to five tiles from the four kinds.
    const sequences: BentoInput[][] = [[]];
    for (let length = 1; length <= 5; length += 1) {
      for (const base of sequences.filter((sequence) => sequence.length === length - 1)) {
        for (const kind of kinds) sequences.push([...base, kind]);
      }
    }
    for (const sequence of sequences) {
      const tiles = packBento(sequence);
      assert.equal(tiles.length, sequence.length);
      assertGapless(tiles);
    }
  });

  it("keeps long runs gapless and in order", () => {
    for (let count = 1; count <= 12; count += 1) {
      const items = Array.from({ length: count }, (_, i) => auto(i % 3 !== 1));
      const tiles = packBento(items);
      assertGapless(tiles);
      assertReadingOrder(tiles);
    }
  });

  it("alternates the square's side from group to group", () => {
    const tiles = packBento(Array.from({ length: 6 }, () => auto()));
    assert.deepEqual(
      tiles.map((tile) => [tile.shape, tile.col, tile.row]),
      [
        ["large", 1, 1],
        ["half", 3, 1],
        ["half", 3, 2],
        ["half", 1, 3],
        ["half", 1, 4],
        ["large", 3, 3],
      ],
    );
  });

  it("gives the square to the tile with a picture", () => {
    const tiles = packBento([auto(false), auto(false), auto(true)]);
    assert.equal(tiles[2]!.shape, "large");
    const flipped = packBento([
      auto(true),
      auto(false),
      auto(false),
      auto(true),
      auto(false),
      auto(false),
    ]);
    assert.equal(flipped[3]!.shape, "large");
  });

  it("makes a lone picture wide and a lone plain link one row", () => {
    assert.deepEqual(packBento([auto(true)]), [{ shape: "wide", col: 1, row: 1, w: 4, h: 2 }]);
    assert.deepEqual(packBento([auto(false)]), [{ shape: "full", col: 1, row: 1, w: 4, h: 1 }]);
  });

  it("puts highlighted and full-row tiles across the grid, in order", () => {
    const tiles = packBento([hero, auto(), auto(), full, auto(false)]);
    assert.deepEqual(
      tiles.map((tile) => [tile.shape, tile.row]),
      [
        ["hero", 1],
        ["large", 3],
        ["large", 3],
        ["full", 5],
        ["full", 6],
      ],
    );
  });

  it("is deterministic", () => {
    const items = [auto(), auto(false), hero, auto(), auto(), auto(false), auto()];
    assert.deepEqual(packBento(items), packBento(items));
  });
});

describe("coverFrameAspect", () => {
  const link = (key: string, image = true, featured = false): CoverSlot => ({
    key,
    kind: "link",
    featured,
    image,
  });
  const slots: CoverSlot[] = [
    link("a"),
    link("b", false),
    link("c", false),
    { key: "t", kind: "text" },
    link("d"),
  ];

  it("is the card's shape in the cover layouts", () => {
    assert.equal(coverFrameAspect("visual", slots, "a"), 3 / 4);
    assert.equal(coverFrameAspect("visual", [link("f", true, true)], "f"), 16 / 9);
  });

  it("is only the highlighted link's frame in the list", () => {
    assert.equal(coverFrameAspect("simple", slots, "a"), null);
    assert.equal(coverFrameAspect("simple", [link("f", true, true)], "f"), 2);
  });

  it("follows the tile each link gets in the bento grid", () => {
    // a, b, c: a square beside two short tiles; d alone after the text: wide.
    assert.equal(coverFrameAspect("bento", slots, "a"), 1);
    assert.equal(coverFrameAspect("bento", slots, "b"), 0.8);
    assert.equal(coverFrameAspect("bento", slots, "d"), 2);
    assert.equal(coverFrameAspect("bento", slots, "t"), null);
    assert.equal(coverFrameAspect("bento", slots, "missing"), null);
  });
});
