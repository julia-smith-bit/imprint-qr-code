import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  UNITS_PER_GRAPHEME,
  clipGraphemes,
  graphemeCount,
  limitText,
  normalizeText,
  wellFormed,
} from "./text.ts";

const FAMILY = "👨‍👩‍👧‍👦"; // 11 code units, one character
const RAINBOW = "🏳️‍🌈";
const SCOTLAND = "🏴󠁧󠁢󠁳󠁣󠁴󠁿"; // 14 code units
const THUMB = "👍🏽";
const KEYCAP = "1️⃣";

describe("graphemeCount", () => {
  it("counts plain text by length", () => {
    assert.equal(graphemeCount("Spring catalogs"), 15);
    assert.equal(graphemeCount("two\nlines"), 9);
  });

  it("counts each emoji as one character", () => {
    for (const emoji of [FAMILY, RAINBOW, SCOTLAND, THUMB, KEYCAP, "🎉"]) {
      assert.equal(graphemeCount(emoji), 1, emoji);
    }
    assert.equal(graphemeCount(`Hi ${FAMILY}!`), 5);
  });

  it("counts a letter with combining accents once", () => {
    assert.equal(graphemeCount("é"), 1);
  });
});

describe("clipGraphemes", () => {
  it("leaves text within the limit alone", () => {
    assert.equal(clipGraphemes("Shop", 4), "Shop");
    assert.equal(clipGraphemes(`${FAMILY}${FAMILY}`, 2), `${FAMILY}${FAMILY}`);
  });

  it("never cuts an emoji in half", () => {
    assert.equal(clipGraphemes(`ab${FAMILY}cd`, 3), `ab${FAMILY}`);
    assert.equal(clipGraphemes(`${SCOTLAND}${THUMB}`, 1), SCOTLAND);
    assert.equal(clipGraphemes("ab🎉", 2), "ab");
  });

  it("caps stacked combining marks by code units", () => {
    const zalgo = `a${"́".repeat(500)}b`;
    const clipped = clipGraphemes(zalgo, 2);
    assert.ok(clipped.length <= 2 * UNITS_PER_GRAPHEME);
    assert.equal(wellFormed(clipped), clipped);
  });
});

describe("normalizeText", () => {
  it("drops lone surrogates (half an emoji)", () => {
    assert.equal(wellFormed("ok\uD83D"), "ok");
    assert.equal(wellFormed("\uDE00ok"), "ok");
    assert.equal(wellFormed(`ok${FAMILY}`), `ok${FAMILY}`);
  });

  it("stores accents in one form (NFC)", () => {
    assert.equal(normalizeText("Café"), "Café");
    assert.equal(normalizeText("Café").length, 4);
  });

  it("keeps the joiners and selectors emojis are made of", () => {
    for (const emoji of [FAMILY, RAINBOW, SCOTLAND, THUMB, KEYCAP]) {
      assert.equal(normalizeText(emoji), emoji);
    }
  });
});

describe("limitText", () => {
  it("lets text through up to the limit, counting an emoji as one", () => {
    assert.equal(limitText("ab", `ab${FAMILY}`, 3), `ab${FAMILY}`);
  });

  it("ignores typing once full", () => {
    assert.equal(limitText("abc", "abcd", 3), "abc");
  });

  it("cuts a paste short without splitting an emoji", () => {
    assert.equal(limitText("a", `a${THUMB}${FAMILY}xyz`, 3), `a${THUMB}${FAMILY}`);
  });

  it("cuts a paste in the middle, keeping the text after it", () => {
    assert.equal(limitText("ab", "aXYZb", 4), "aXYb");
  });

  it("cuts a paste that replaces a full field instead of ignoring it", () => {
    assert.equal(limitText("abc", "wxyz", 3), "wxy");
    assert.equal(limitText("abc", "aXYZ", 3), "aXY");
  });

  it("ignores typing once full, wherever the caret is", () => {
    assert.equal(limitText("abc", "aXbc", 3), "abc");
  });

  it("lets text already over the limit be shortened", () => {
    assert.equal(limitText("abcdef", "abcde", 3), "abcde");
    assert.equal(limitText("abcdef", "abcdefg", 3), "abcdef");
  });
});

describe("wellFormed", () => {
  it("keeps pairs next to lone halves", () => {
    assert.equal(wellFormed(`\uDE00${THUMB}\uD83D`), THUMB);
    assert.equal(wellFormed("\uD83D😀"), "😀");
    assert.equal(wellFormed("\uDE00\uDE00x"), "x");
  });
});
