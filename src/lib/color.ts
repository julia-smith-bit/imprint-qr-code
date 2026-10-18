/**
 * Color math shared by the QR studio and page themes: WCAG contrast, OKLab
 * mixing and lightness changes, and the readability guard that keeps every
 * page theme legible. Pure and dependency-free, so the studio and the server
 * reach the same answer for the same colors.
 */

/** `#RRGGBB`, uppercase. The only color format a theme stores. */
export type Hex = string;

const HEX6 = /^#[0-9A-F]{6}$/;

export function isHex6(value: unknown): value is Hex {
  return typeof value === "string" && HEX6.test(value);
}

type Rgb = { r: number; g: number; b: number };

/** 0–255 channels from `#RRGGBB`. */
export function hexToRgb(hex: Hex): Rgb {
  const raw = hex.replace("#", "");
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

function channelHex(value: number): string {
  const clamped = Math.min(255, Math.max(0, Math.round(value)));
  return clamped.toString(16).padStart(2, "0").toUpperCase();
}

export function rgbToHex({ r, g, b }: Rgb): Hex {
  return `#${channelHex(r)}${channelHex(g)}${channelHex(b)}`;
}

// ---------- WCAG contrast

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

export function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** The weakest contrast of `color` against any of `backgrounds`. */
export function minContrast(color: Hex, backgrounds: readonly Hex[]): number {
  return Math.min(...backgrounds.map((bg) => contrastRatio(color, bg)));
}

/** Dark surfaces get light text; the split matches WCAG's mid-grey. */
export function isDark(hex: Hex): boolean {
  return relativeLuminance(hex) < 0.18;
}

// ---------- OKLab / OKLCH (Björn Ottosson's formulas)

type Oklab = { L: number; a: number; b: number };
type Oklch = { L: number; C: number; h: number };

function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function fromLinear(value: number): number {
  const v = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return v * 255;
}

export function hexToOklab(hex: Hex): Oklab {
  const { r, g, b } = hexToRgb(hex);
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

/** Linear sRGB for an OKLab color; channels may fall outside 0–1. */
function oklabToLinear({ L, a, b }: Oklab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

function inGamut(channels: readonly number[]): boolean {
  return channels.every((c) => c >= -0.0001 && c <= 1.0001);
}

export function oklabToHex(color: Oklab): Hex {
  const [r, g, b] = oklabToLinear(color);
  return rgbToHex({
    r: fromLinear(clamp01(r)),
    g: fromLinear(clamp01(g)),
    b: fromLinear(clamp01(b)),
  });
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function hexToOklch(hex: Hex): Oklch {
  const { L, a, b } = hexToOklab(hex);
  const C = Math.hypot(a, b);
  const h = C < 1e-6 ? 0 : (Math.atan2(b, a) * 180) / Math.PI;
  return { L, C, h: (h + 360) % 360 };
}

/** OKLCH to hex, lowering chroma (keeping lightness and hue) until it fits sRGB. */
export function oklchToHex({ L, C, h }: Oklch): Hex {
  const rad = (h * Math.PI) / 180;
  const lab = (chroma: number): Oklab => ({
    L: clamp01(L),
    a: chroma * Math.cos(rad),
    b: chroma * Math.sin(rad),
  });
  if (inGamut(oklabToLinear(lab(C)))) return oklabToHex(lab(C));
  let lo = 0;
  let hi = C;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToLinear(lab(mid)))) lo = mid;
    else hi = mid;
  }
  return oklabToHex(lab(lo));
}

/** `t` of the way from `a` to `b`, mixed in OKLab (0 = a, 1 = b). */
export function mix(a: Hex, b: Hex, t: number): Hex {
  const x = hexToOklab(a);
  const y = hexToOklab(b);
  return oklabToHex({
    L: x.L + (y.L - x.L) * t,
    a: x.a + (y.a - x.a) * t,
    b: x.b + (y.b - x.b) * t,
  });
}

/** The same hue and chroma at another OKLab lightness (0–1). */
export function withLightness(hex: Hex, lightness: number): Hex {
  const { C, h } = hexToOklch(hex);
  return oklchToHex({ L: lightness, C, h });
}

// ---------- readability guard

export type ContrastFix = { color: Hex; adjusted: boolean };

/**
 * `color` if it already reaches `min` against every background; otherwise
 * the nearest shade of it (same hue, lightness moved away from the
 * backgrounds) that does. Falls back to black or white, whichever reads
 * better, when no shade of the hue can reach `min`.
 */
export function ensureContrast(color: Hex, backgrounds: readonly Hex[], min: number): ContrastFix {
  if (minContrast(color, backgrounds) >= min) return { color, adjusted: false };
  const start = hexToOklch(color).L;
  const lightBackground = backgrounds.every((bg) => !isDark(bg));
  const darkBackground = backgrounds.every((bg) => isDark(bg));
  const directions: number[] = darkBackground ? [1, 0] : lightBackground ? [0, 1] : [0, 1];

  for (const target of directions) {
    if (minContrast(withLightness(color, target), backgrounds) < min) continue;
    // Smallest move toward `target` that passes (contrast grows monotonically
    // as lightness moves away from the backgrounds).
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 28; i += 1) {
      const mid = (lo + hi) / 2;
      const candidate = withLightness(color, start + (target - start) * mid);
      if (minContrast(candidate, backgrounds) >= min) hi = mid;
      else lo = mid;
    }
    let fixed = withLightness(color, start + (target - start) * hi);
    // Hex rounding can land a hair under the line: keep stepping until it passes.
    for (let step = 1; minContrast(fixed, backgrounds) < min && step <= 40; step += 1) {
      fixed = withLightness(color, start + (target - start) * Math.min(1, hi + step * 0.005));
    }
    if (minContrast(fixed, backgrounds) >= min) return { color: fixed, adjusted: true };
  }

  const black = "#000000";
  const white = "#FFFFFF";
  return {
    color: minContrast(black, backgrounds) >= minContrast(white, backgrounds) ? black : white,
    adjusted: true,
  };
}

/** The first candidate that reaches `min` on `background`, else the best one. */
export function pickReadable(background: Hex, candidates: readonly Hex[], min: number): Hex {
  for (const candidate of candidates) {
    if (contrastRatio(candidate, background) >= min) return candidate;
  }
  return [...candidates].sort(
    (x, y) => contrastRatio(y, background) - contrastRatio(x, background),
  )[0]!;
}

/**
 * `top` laid over `bottom` at `alpha`, the way a browser paints a
 * semi-transparent layer (per channel, in sRGB).
 */
export function overlay(bottom: Hex, top: Hex, alpha: number): Hex {
  const b = hexToRgb(bottom);
  const t = hexToRgb(top);
  return rgbToHex({
    r: t.r * alpha + b.r * (1 - alpha),
    g: t.g * alpha + b.g * (1 - alpha),
    b: t.b * alpha + b.b * (1 - alpha),
  });
}

/** `rgba(r, g, b, alpha)` for shadows and hairlines. */
export function rgba(hex: Hex, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
