import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contrastRatio, minContrast, rgbToHex } from "./color.ts";
import { FREE_ENTITLEMENTS } from "./entitlements.ts";
import {
  BACKDROPS,
  CARD_STYLES,
  DEFAULT_THEME,
  PRESET_LIST,
  TEXT_CONTRAST,
  UI_CONTRAST,
  paletteFromPixels,
  parseTheme,
  photoHeight,
  photoHeightPx,
  resolveTheme,
  sanitizeBanner,
  sanitizeTheme,
  serializeTheme,
  type ResolvedTheme,
  type ThemeSettings,
} from "./theme.ts";

/** Every readability rule a page theme promises (WCAG 2.2 AA). */
function assertReadable(theme: ResolvedTheme, label: string) {
  const { colors, grounds } = theme;
  assert.ok(
    minContrast(colors.foreground, grounds) >= TEXT_CONTRAST,
    `${label}: text ${colors.foreground} on ${grounds.join(", ")}`,
  );
  assert.ok(
    minContrast(colors.mutedForeground, grounds) >= TEXT_CONTRAST,
    `${label}: secondary text ${colors.mutedForeground} on ${grounds.join(", ")}`,
  );
  assert.ok(
    contrastRatio(colors.primaryForeground, colors.primary) >= TEXT_CONTRAST,
    `${label}: button label ${colors.primaryForeground} on ${colors.primary}`,
  );
  assert.ok(
    minContrast(colors.primary, [colors.background, colors.card]) >= UI_CONTRAST,
    `${label}: accent ${colors.primary} on the page`,
  );
  assert.ok(
    contrastRatio(theme.qr.fg, theme.qr.bg) >= 4,
    `${label}: QR ${theme.qr.fg} on ${theme.qr.bg}`,
  );
}

describe("presets", () => {
  it("every preset passes every readability rule, with every background", () => {
    for (const preset of PRESET_LIST) {
      for (const backdrop of BACKDROPS) {
        for (const cards of CARD_STYLES) {
          const theme = resolveTheme({ v: 1, preset: preset.id, backdrop, cards });
          assertReadable(theme, `${preset.id}/${backdrop}/${cards}`);
        }
      }
    }
  });

  it("the default theme is Identicuz's own look, token for token", () => {
    const theme = resolveTheme(DEFAULT_THEME);
    assert.equal(theme.presetId, "paper");
    assert.deepEqual(theme.adjusted, []);
    const expected: Record<string, string> = {
      "--color-background": "#F3EFE8",
      "--color-foreground": "#1A1814",
      "--color-card": "#FAF8F4",
      "--color-muted-foreground": "#6F6A62",
      "--color-border": "#DDD6C8",
      "--color-primary": "#1A1814",
      "--color-primary-foreground": "#FAF8F4",
      "--color-well": "#E8E2D6",
      "--font-display": '"Instrument Serif", ui-serif, Georgia, "Times New Roman", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif',
      "--tracking-display": "-0.03em",
      "--radius-lg": "1rem",
      "--radius-2xl": "2rem",
      "--page-backdrop": "none",
      "--page-shadow-border":
        "0px 0px 0px 1px rgba(26, 24, 20, 0.08), 0px 1px 2px -1px rgba(26, 24, 20, 0.06), 0px 2px 8px 0px rgba(26, 24, 20, 0.04)",
      "--page-shadow-border-hover":
        "0px 0px 0px 1px rgba(26, 24, 20, 0.12), 0px 2px 8px -1px rgba(26, 24, 20, 0.08), 0px 8px 20px 0px rgba(26, 24, 20, 0.06)",
    };
    for (const [name, value] of Object.entries(expected)) {
      assert.equal(theme.vars[name], value, name);
    }
    assert.equal(theme.branding, true);
    assert.equal(theme.scheme, "light");
  });

  it("dark presets say so, for form controls and the browser bar", () => {
    assert.equal(resolveTheme({ v: 1, preset: "ink" }).scheme, "dark");
    assert.equal(resolveTheme({ v: 1, preset: "blueprint" }).scheme, "dark");
  });

  it("suggests QR colors that are dark on light", () => {
    const blueprint = resolveTheme({ v: 1, preset: "blueprint" });
    assert.equal(blueprint.qr.bg, "#FFFFFF");
    const navy = resolveTheme({ v: 1, preset: "navy" });
    assert.equal(navy.qr.fg, "#1E3A5F");
  });
});

describe("custom palettes", () => {
  it("500 random palettes always resolve to readable pages", () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const color = () => rgbToHex({ r: random() * 255, g: random() * 255, b: random() * 255 });
    for (let i = 0; i < 500; i += 1) {
      const settings: ThemeSettings = {
        v: 1,
        preset: PRESET_LIST[i % PRESET_LIST.length]!.id,
        palette: { background: color(), ink: color(), surface: color(), accent: color() },
        backdrop: BACKDROPS[i % BACKDROPS.length],
        cards: CARD_STYLES[i % CARD_STYLES.length],
      };
      assertReadable(resolveTheme(settings), `palette ${i} ${JSON.stringify(settings.palette)}`);
    }
  });

  it("reports which seed colors it adjusted", () => {
    const theme = resolveTheme({
      v: 1,
      preset: "paper",
      palette: { background: "#FFFFFF", ink: "#BBBBBB", surface: "#FFFFFF", accent: "#EEEEEE" },
    });
    assert.deepEqual(theme.adjusted, ["ink", "accent"]);
  });
});

describe("sanitizeTheme", () => {
  it("keeps only known settings with allowed values", () => {
    const theme = sanitizeTheme({
      preset: "riso",
      font: "comic-sans",
      corners: "round",
      cards: "outline",
      extra: "<script>",
      banner: { imageId: "not-an-image-id", focus: 0 },
    });
    assert.deepEqual(theme, { v: 1, preset: "riso", corners: "round" });
  });

  it("drops settings equal to the preset's own", () => {
    assert.deepEqual(sanitizeTheme({ preset: "navy", font: "bookish", cards: "outline" }), {
      v: 1,
      preset: "navy",
    });
  });

  it("rejects anything that isn't a plain hex color", () => {
    for (const bad of [
      "red;}body{display:none",
      "url(javascript:alert(1))",
      "expression(alert(1))",
      "#12345",
      "var(--x)",
    ]) {
      const theme = sanitizeTheme({
        preset: "paper",
        palette: { background: bad, ink: "#111111", surface: "#FFFFFF", accent: "#111111" },
      });
      assert.equal(theme.palette, undefined, bad);
    }
    const ok = sanitizeTheme({
      preset: "paper",
      palette: { background: "fafafa", ink: "#111111", surface: "#ffffff", accent: "#111111" },
    });
    assert.deepEqual(ok.palette, {
      background: "#FAFAFA",
      ink: "#111111",
      surface: "#FFFFFF",
      accent: "#111111",
    });
  });

  it("falls back to Paper for unknown presets and broken JSON", () => {
    assert.deepEqual(sanitizeTheme({ preset: "neon" }), DEFAULT_THEME);
    assert.deepEqual(parseTheme("{not json"), DEFAULT_THEME);
    assert.deepEqual(parseTheme("{}"), DEFAULT_THEME);
    assert.deepEqual(parseTheme(`{"preset":"ink","pad":"${"x".repeat(3000)}"}`), DEFAULT_THEME);
  });

  it("round-trips through storage", () => {
    const theme: ThemeSettings = {
      v: 1,
      preset: "forest",
      corners: "sharp",
      banner: { imageId: "abcdefghij0123456789", focus: 0 },
    };
    assert.deepEqual(parseTheme(serializeTheme(theme)), theme);
  });
});

describe("page photo", () => {
  const IMAGE = "abcdefghij0123456789";

  it("a photo behind the whole page keeps every preset readable over black and white photos", () => {
    for (const preset of PRESET_LIST) {
      for (const cards of CARD_STYLES) {
        for (const tint of ["light", "strong"] as const) {
          const theme = resolveTheme({
            v: 1,
            preset: preset.id,
            cards,
            banner: { imageId: IMAGE, focus: 50, display: "page", tint },
          });
          assert.equal(theme.photo?.display, "page");
          assert.ok(theme.photo!.scrim >= 0.4 && theme.photo!.scrim <= 1);
          // grounds now include the tinted photo at its two extremes.
          assert.equal(theme.grounds.length, 4, preset.id);
          assertReadable(theme, `${preset.id}/${cards}/${tint} photo`);
        }
      }
    }
  });

  it("500 random palettes stay readable over a whole-page photo", () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const color = () => rgbToHex({ r: random() * 255, g: random() * 255, b: random() * 255 });
    for (let i = 0; i < 500; i += 1) {
      const theme = resolveTheme({
        v: 1,
        preset: "paper",
        palette: { background: color(), ink: color(), surface: color(), accent: color() },
        banner: {
          imageId: IMAGE,
          focus: 50,
          display: "page",
          tint: i % 2 ? "strong" : "light",
        },
      });
      assertReadable(theme, `photo palette ${i}`);
    }
  });

  it("a strong tint is stronger than a light one", () => {
    const light = resolveTheme({
      v: 1,
      preset: "ink",
      banner: { imageId: IMAGE, focus: 0, display: "page" },
    });
    const strong = resolveTheme({
      v: 1,
      preset: "ink",
      banner: { imageId: IMAGE, focus: 0, display: "page", tint: "strong" },
    });
    assert.ok(strong.photo!.scrim > light.photo!.scrim);
    assert.equal(light.vars["--page-photo-scrim"], String(light.photo!.scrim));
  });

  it("a banner leaves the page's colors and pattern alone", () => {
    const plain = resolveTheme({ v: 1, preset: "riso" });
    const withBanner = resolveTheme({
      v: 1,
      preset: "riso",
      banner: { imageId: IMAGE, focus: 50 },
    });
    assert.equal(withBanner.photo?.display, "banner");
    assert.deepEqual(withBanner.colors, plain.colors);
    assert.equal(withBanner.vars["--page-backdrop"], plain.vars["--page-backdrop"]);
    assert.equal(withBanner.vars["--page-photo-scrim"], undefined);
  });

  it("keeps only allowed photo settings and drops the defaults", () => {
    const theme = sanitizeTheme({
      preset: "paper",
      banner: {
        imageId: IMAGE,
        focus: 0,
        display: "banner",
        height: "tall",
        fade: "soft",
        tint: "neon",
        blur: "yes",
        extra: "<script>",
      },
    });
    assert.deepEqual(theme.banner, { imageId: IMAGE, focus: 0, height: "tall" });
    // Banners saved before display settings existed read as the full-width banner.
    assert.equal(
      resolveTheme({ v: 1, preset: "paper", banner: { imageId: IMAGE, focus: 50 } }).photo?.display,
      "banner",
    );
    assert.equal(
      resolveTheme({
        v: 1,
        preset: "paper",
        banner: { imageId: IMAGE, focus: 50, display: "framed", blur: true },
      }).photo?.blur,
      false,
    );
  });

  it("reads older position words and keeps focus a whole percentage", () => {
    const focus = (value: unknown) => sanitizeBanner({ imageId: IMAGE, focus: value })?.focus;
    assert.equal(focus("top"), 0);
    assert.equal(focus("center"), 50);
    assert.equal(focus("bottom"), 100);
    assert.equal(focus(33.4), 33);
    assert.equal(focus(-20), 0);
    assert.equal(focus(250), 100);
    assert.equal(focus(Number.NaN), 50);
    assert.equal(focus("left"), 50);
    assert.equal(focus(undefined), 50);
  });

  it("keeps the photo's visible area only with its ratio", () => {
    const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    assert.deepEqual(sanitizeBanner({ imageId: IMAGE, focus: 50, ratio: 1.5, crop }), {
      imageId: IMAGE,
      focus: 50,
      ratio: 1.5,
      crop,
    });
    // Without a ratio the area can't be drawn, so it is dropped.
    assert.equal(sanitizeBanner({ imageId: IMAGE, focus: 50, crop })?.crop, undefined);
    assert.equal(
      sanitizeBanner({ imageId: IMAGE, focus: 50, ratio: 1.5, crop: { x: 0.8, y: 0, w: 0.5, h: 1 } })
        ?.crop,
      undefined,
    );
    // The settings of an earlier studio (position across, zoom) are ignored.
    assert.deepEqual(sanitizeBanner({ imageId: IMAGE, focus: 50, focusX: 10, zoom: 2 }), {
      imageId: IMAGE,
      focus: 50,
    });
  });

  it("draws the area in a banner or frame, never behind the whole page", () => {
    const crop = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    const at = (display: "banner" | "framed" | "page") =>
      resolveTheme({
        v: 1,
        preset: "paper",
        banner: { imageId: IMAGE, focus: 50, ratio: 1.5, crop, display },
      }).photo?.crop;
    assert.deepEqual(at("banner"), crop);
    assert.deepEqual(at("framed"), crop);
    assert.equal(at("page"), null);
    assert.equal(
      resolveTheme({ v: 1, preset: "paper", banner: { imageId: IMAGE, focus: 10 } }).photo?.crop,
      null,
    );
  });

  it("keeps the logo's visible area with the theme", () => {
    const logoCrop = { ratio: 2, crop: { x: 0, y: 0, w: 0.5, h: 1 } };
    const theme = sanitizeTheme({ v: 1, preset: "ink", logoCrop });
    assert.deepEqual(theme.logoCrop, logoCrop);
    assert.deepEqual(resolveTheme(theme).logoCrop, logoCrop);
    assert.equal(sanitizeTheme({ v: 1, preset: "ink", logoCrop: { crop: logoCrop.crop } }).logoCrop, undefined);
    assert.equal(resolveTheme({ v: 1, preset: "ink" }).logoCrop, null);
  });

  it("keeps a sensible photo ratio only", () => {
    const ratio = (value: unknown) =>
      sanitizeBanner({ imageId: IMAGE, focus: 50, ratio: value })?.ratio;
    assert.equal(ratio(4 / 3), 1.333);
    assert.equal(ratio(0.75), 0.75);
    assert.equal(ratio(0), undefined);
    assert.equal(ratio(40), undefined);
    assert.equal(ratio("1.5"), undefined);
    assert.equal(ratio(Number.POSITIVE_INFINITY), undefined);
  });

  it("sizes the banner from the page's width only", () => {
    for (const height of ["short", "medium", "tall"] as const) {
      for (const ratio of [null, 0.75, 1.5, 3]) {
        const css = photoHeight(height, ratio);
        // Viewport height units change while a phone's browser bars move.
        assert.doesNotMatch(css, /vh|svh|dvh|lvh/);
        assert.match(css, /^clamp\(\d+px, .+, \d+px\)$/);
      }
    }
    // On a phone a 4:3 photo shows whole (390 / (4/3) = 292.5); on a wide screen the cap applies.
    assert.equal(photoHeightPx("medium", 4 / 3, 390), 292.5);
    assert.equal(photoHeightPx("medium", 4 / 3, 1440), 480);
    // Never taller than the photo at full width, but never under the floor.
    assert.equal(photoHeightPx("tall", 3, 390), 280);
    assert.equal(photoHeightPx("short", null, 390), 195);
    const theme = resolveTheme({
      v: 1,
      preset: "paper",
      banner: { imageId: IMAGE, focus: 50, ratio: 1.5 },
    });
    assert.equal(theme.vars["--page-photo-height"], photoHeight("medium", 1.5));
    assert.equal(theme.photo?.ratio, 1.5);
  });

  it("without the plan, a whole-page photo shows as the banner", () => {
    const theme = resolveTheme(
      {
        v: 1,
        preset: "paper",
        banner: { imageId: IMAGE, focus: 50, display: "page", tint: "strong" },
      },
      { ...FREE_ENTITLEMENTS, pagePhoto: false },
    );
    assert.equal(theme.photo?.display, "banner");
    assert.equal(theme.photo?.scrim, 0);
  });
});

describe("paletteFromPixels", () => {
  const fill = (rgb: [number, number, number], count: number) =>
    Array.from({ length: count }, () => rgb);

  it("builds three readable palettes around a logo's brand color", () => {
    // A red mark on a white square, with a little black text.
    const pixels = [
      ...fill([255, 255, 255], 600),
      ...fill([214, 40, 40], 300),
      ...fill([20, 20, 20], 100),
    ];
    const palettes = paletteFromPixels(pixels);
    assert.deepEqual(
      palettes.map((p) => p.name),
      ["Light", "Tinted", "Dark"],
    );
    const light = palettes[0]!.palette;
    assert.equal(light.accent, "#D62828");
    for (const { name, palette } of palettes) {
      assertReadable(resolveTheme({ v: 1, preset: "paper", palette }), `logo ${name}`);
    }
    assert.equal(
      resolveTheme({ v: 1, preset: "paper", palette: palettes[2]!.palette }).scheme,
      "dark",
    );
  });

  it("gives neutral palettes for a black-and-white logo", () => {
    const palettes = paletteFromPixels([...fill([0, 0, 0], 50), ...fill([255, 255, 255], 50)]);
    assert.equal(palettes.length, 3);
    const background = palettes[0]!.palette.background;
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(background.slice(i, i + 2), 16));
    assert.ok(Math.max(r!, g!, b!) - Math.min(r!, g!, b!) <= 2);
  });

  it("returns nothing without pixels", () => {
    assert.deepEqual(paletteFromPixels([]), []);
  });
});

describe("entitlements", () => {
  it("ignores what the plan doesn't include, keeping the preset's look", () => {
    const settings: ThemeSettings = {
      v: 1,
      preset: "navy",
      palette: { background: "#000000", ink: "#FFFFFF", surface: "#111111", accent: "#FFFFFF" },
      hideBranding: true,
    };
    const limited = resolveTheme(settings, { ...FREE_ENTITLEMENTS, customColors: false });
    assert.equal(limited.colors.background, "#F7F4EF");
    // Hiding the footer needs a plan that allows it; none does yet.
    assert.equal(resolveTheme(settings).branding, true);
    assert.equal(
      resolveTheme(settings, { ...FREE_ENTITLEMENTS, hideBranding: true }).branding,
      false,
    );
  });
});
