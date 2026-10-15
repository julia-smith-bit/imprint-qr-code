import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  contrastRatio,
  ensureContrast,
  hexToOklab,
  hexToOklch,
  isDark,
  minContrast,
  mix,
  oklabToHex,
  pickReadable,
  rgba,
  withLightness,
} from "./color.ts";
import { contrastRatio as qrContrastRatio, isLowContrast } from "./qr.ts";

describe("contrast", () => {
  it("measures black on white as 21:1 and a color on itself as 1:1", () => {
    assert.equal(contrastRatio("#000000", "#FFFFFF"), 21);
    assert.equal(contrastRatio("#1E3A5F", "#1E3A5F"), 1);
  });

  it("is the same function the QR studio uses", () => {
    assert.equal(qrContrastRatio, contrastRatio);
    assert.equal(isLowContrast("#1A1814", "#FFFFFF"), false);
    assert.equal(isLowContrast("#DDDDDD", "#FFFFFF"), true);
  });

  it("tells dark grounds from light ones", () => {
    assert.equal(isDark("#1A1814"), true);
    assert.equal(isDark("#F3EFE8"), false);
  });
});

describe("OKLab", () => {
  it("round-trips sRGB colors", () => {
    for (const hex of ["#000000", "#FFFFFF", "#1A1814", "#E8467C", "#1F4E8C", "#7F7F7F"]) {
      assert.equal(oklabToHex(hexToOklab(hex)), hex);
    }
  });

  it("mixes from one color to the other", () => {
    assert.equal(mix("#1A1814", "#F3EFE8", 0), "#1A1814");
    assert.equal(mix("#1A1814", "#F3EFE8", 1), "#F3EFE8");
    const middle = hexToOklab(mix("#000000", "#FFFFFF", 0.5)).L;
    assert.ok(middle > 0.45 && middle < 0.55);
  });

  it("changes lightness while keeping the hue", () => {
    const lighter = withLightness("#1E3A5F", 0.8);
    assert.ok(Math.abs(hexToOklch(lighter).L - 0.8) < 0.02);
    const hueBefore = hexToOklch("#1E3A5F").h;
    const hueAfter = hexToOklch(lighter).h;
    assert.ok(Math.abs(hueBefore - hueAfter) < 6);
  });
});

describe("ensureContrast", () => {
  it("keeps a color that already passes", () => {
    assert.deepEqual(ensureContrast("#1A1814", ["#F3EFE8"], 4.5), {
      color: "#1A1814",
      adjusted: false,
    });
  });

  it("darkens text on light grounds and lightens it on dark ones", () => {
    const onLight = ensureContrast("#C8743A", ["#F3EFE8", "#FAF8F4"], 4.5);
    assert.equal(onLight.adjusted, true);
    assert.ok(minContrast(onLight.color, ["#F3EFE8", "#FAF8F4"]) >= 4.5);
    assert.ok(hexToOklch(onLight.color).L < hexToOklch("#C8743A").L);

    const onDark = ensureContrast("#3A2219", ["#1A1814"], 4.5);
    assert.ok(contrastRatio(onDark.color, "#1A1814") >= 4.5);
    assert.ok(hexToOklch(onDark.color).L > hexToOklch("#3A2219").L);
  });

  it("moves only as far as it needs to", () => {
    const fixed = ensureContrast("#8A8A8A", ["#FFFFFF"], 4.5).color;
    assert.ok(contrastRatio(fixed, "#FFFFFF") < 5);
  });

  it("falls back to black or white when no shade can reach the target", () => {
    const fixed = ensureContrast("#777777", ["#000000", "#FFFFFF"], 7);
    assert.equal(fixed.adjusted, true);
    assert.ok(fixed.color === "#000000" || fixed.color === "#FFFFFF");
  });
});

describe("pickReadable and rgba", () => {
  it("takes the first candidate that passes", () => {
    assert.equal(pickReadable("#1A1814", ["#2A2A2A", "#FAF8F4", "#FFFFFF"], 4.5), "#FAF8F4");
  });

  it("formats shadow colors", () => {
    assert.equal(rgba("#1A1814", 0.08), "rgba(26, 24, 20, 0.08)");
  });
});
