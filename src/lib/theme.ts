import {
  contrastRatio,
  ensureContrast,
  hexToOklab,
  hexToOklch,
  isDark,
  isHex6,
  minContrast,
  mix,
  oklabToHex,
  oklchToHex,
  overlay,
  pickReadable,
  rgba,
  rgbToHex,
  type Hex,
} from "./color.ts";
import { sanitizeCrop, sanitizeRatio, type ImageCrop } from "./crop.ts";
import { FREE_ENTITLEMENTS, type Entitlements } from "./entitlements.ts";
import { isImageId } from "./images.ts";

/**
 * Page themes: how a Link Hub or contact page looks. A creator picks a preset
 * and may change a few curated settings on top (four seed colors, a font
 * pair, corners, card style, background, header). Identicuz derives every
 * other token with the same relationships as its own look, and enforces
 * readability, so any combination is still an Identicuz page.
 *
 * A theme is stored as the preset id plus only the settings that differ from
 * it; improving a preset reaches every page that uses it. Everything here is
 * pure and shared by the studio, the server and the public pages.
 */

export const THEME_VERSION = 1;
/** Stored theme JSON never needs more; anything longer is ignored. */
export const THEME_JSON_MAX = 2048;

export const PRESET_IDS = [
  "paper",
  "ink",
  "navy",
  "forest",
  "newsprint",
  "terracotta",
  "riso",
  "blueprint",
  "gallery",
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const FONT_PAIR_IDS = [
  "editorial",
  "bookish",
  "warm",
  "grotesk",
  "poster",
  "technical",
  "plain",
] as const;
export type FontPairId = (typeof FONT_PAIR_IDS)[number];

export const CORNERS = ["sharp", "soft", "round"] as const;
export type Corners = (typeof CORNERS)[number];

export const CARD_STYLES = ["filled", "outline", "raised", "plain"] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

export const BACKDROPS = [
  "solid",
  "gradient",
  "grain",
  "dots",
  "grid",
  "halftone",
  "marks",
] as const;
export type Backdrop = (typeof BACKDROPS)[number];

export const HEADER_ALIGNS = ["center", "left"] as const;
export type HeaderAlign = (typeof HEADER_ALIGNS)[number];

export const HEADER_MEDIA = ["card", "circle", "plain"] as const;
export type HeaderMedia = (typeof HEADER_MEDIA)[number];

/**
 * Which band of the photo stays in view when the frame crops it: 0 keeps the
 * top, 100 the bottom (a CSS object-position percentage). Older pages stored
 * a word, read as 0, 50 or 100.
 */
export type BannerFocus = number;
export const BANNER_FOCUS_DEFAULT = 50;
const LEGACY_FOCUS: Record<string, BannerFocus> = { top: 0, center: 50, bottom: 100 };

/**
 * How the page photo shows: `banner`, full width at the top, fading into the
 * page; `page`, behind the whole page under a tint of the page's color;
 * `framed`, the original rounded card inside the column.
 */
export const BANNER_DISPLAYS = ["banner", "page", "framed"] as const;
export type BannerDisplay = (typeof BANNER_DISPLAYS)[number];
export const BANNER_HEIGHTS = ["short", "medium", "tall"] as const;
export type BannerHeight = (typeof BANNER_HEIGHTS)[number];
export const BANNER_FADES = ["soft", "crisp"] as const;
export type BannerFade = (typeof BANNER_FADES)[number];
export const BANNER_TINTS = ["light", "strong"] as const;
export type BannerTint = (typeof BANNER_TINTS)[number];

/** The page photo. Settings left out are the defaults (banner, medium, soft, light, sharp). */
export type BannerSettings = {
  imageId: string;
  /** Without an area: which band stays in view (0 top, 100 bottom). */
  focus: BannerFocus;
  /** The visible area (lib/crop.ts), shown whole; needs `ratio`. Wins over `focus`. */
  crop?: ImageCrop;
  /** Width over height, measured when it was chosen (older banners don't have it). */
  ratio?: number;
  display?: BannerDisplay;
  height?: BannerHeight;
  fade?: BannerFade;
  tint?: BannerTint;
  blur?: boolean;
};

/** The four colors a creator chooses; everything else is derived. */
export type Palette = { background: Hex; ink: Hex; surface: Hex; accent: Hex };
export const PALETTE_KEYS = ["background", "ink", "surface", "accent"] as const;

export type ThemeSettings = {
  v: typeof THEME_VERSION;
  preset: PresetId;
  palette?: Palette;
  font?: FontPairId;
  corners?: Corners;
  cards?: CardStyle;
  backdrop?: Backdrop;
  align?: HeaderAlign;
  media?: HeaderMedia;
  banner?: BannerSettings;
  /** The logo's visible area: its frame takes the area's shape. */
  logoCrop?: CropSetting;
  hideBranding?: boolean;
};

/** A visible area with the image's ratio, which drawing it needs. */
export type CropSetting = { ratio: number; crop: ImageCrop };

/** Both parts, or nothing. */
export function sanitizeCropSetting(value: unknown): CropSetting | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const ratio = sanitizeRatio(raw.ratio);
  const crop = sanitizeCrop(raw.crop);
  return ratio && crop ? { ratio, crop } : undefined;
}

export const DEFAULT_THEME: ThemeSettings = { v: THEME_VERSION, preset: "paper" };

/** Every color token a public page uses (the `--color-*` names in styles.css). */
export type ThemeColors = {
  background: Hex;
  foreground: Hex;
  card: Hex;
  cardForeground: Hex;
  muted: Hex;
  mutedForeground: Hex;
  border: Hex;
  input: Hex;
  primary: Hex;
  primaryForeground: Hex;
  secondary: Hex;
  secondaryForeground: Hex;
  accent: Hex;
  accentForeground: Hex;
  ring: Hex;
  well: Hex;
};

type Preset = {
  id: PresetId;
  name: string;
  description: string;
  palette: Palette;
  font: FontPairId;
  corners: Corners;
  cards: CardStyle;
  backdrop: Backdrop;
  align: HeaderAlign;
  media: HeaderMedia;
  /** Hand-tuned tokens that win over derived ones (Paper: Identicuz's own). */
  tokens?: ThemeColors;
};

/** Identicuz's own look, exactly as `src/styles.css` defines it. */
const PAPER_TOKENS: ThemeColors = {
  background: "#F3EFE8",
  foreground: "#1A1814",
  card: "#FAF8F4",
  cardForeground: "#1A1814",
  muted: "#ECE7DE",
  mutedForeground: "#6F6A62",
  border: "#DDD6C8",
  input: "#D4CDC0",
  primary: "#1A1814",
  primaryForeground: "#FAF8F4",
  secondary: "#E7E0D4",
  secondaryForeground: "#1A1814",
  accent: "#E7E0D4",
  accentForeground: "#1A1814",
  ring: "#1A1814",
  well: "#E8E2D6",
};

function preset(
  id: PresetId,
  name: string,
  description: string,
  palette: Palette,
  rest: Partial<Omit<Preset, "id" | "name" | "description" | "palette">> = {},
): Preset {
  return {
    id,
    name,
    description,
    palette,
    font: "editorial",
    corners: "soft",
    cards: "filled",
    backdrop: "solid",
    align: "center",
    media: "card",
    ...rest,
  };
}

export const PRESETS: Record<PresetId, Preset> = {
  paper: preset(
    "paper",
    "Paper",
    "Identicuz's warm paper and ink",
    { background: "#F3EFE8", ink: "#1A1814", surface: "#FAF8F4", accent: "#1A1814" },
    { tokens: PAPER_TOKENS },
  ),
  ink: preset("ink", "Ink", "Dark paper, light type", {
    background: "#1A1814",
    ink: "#F3EFE8",
    surface: "#26231E",
    accent: "#F3EFE8",
  }),
  navy: preset(
    "navy",
    "Navy",
    "Navy ink on cream",
    { background: "#F7F4EF", ink: "#1E3A5F", surface: "#FFFDF9", accent: "#1E3A5F" },
    { font: "bookish", cards: "outline" },
  ),
  forest: preset(
    "forest",
    "Forest",
    "Deep green on pale sage",
    { background: "#F4F7F2", ink: "#1F3D2B", surface: "#FBFDF9", accent: "#1F3D2B" },
    { font: "warm", corners: "round", backdrop: "grain" },
  ),
  newsprint: preset(
    "newsprint",
    "Newsprint",
    "Grey stock, rules between links",
    { background: "#EEEDE8", ink: "#111111", surface: "#F6F5F1", accent: "#111111" },
    { font: "bookish", corners: "sharp", cards: "plain", backdrop: "grain", align: "left" },
  ),
  terracotta: preset(
    "terracotta",
    "Terracotta",
    "Warm clay and cream",
    { background: "#F6ECE4", ink: "#3A2219", surface: "#FCF6F1", accent: "#A8461F" },
    { font: "warm", corners: "round", backdrop: "gradient" },
  ),
  riso: preset(
    "riso",
    "Riso",
    "Risograph blue and pink",
    { background: "#FBF5EE", ink: "#1D2A6B", surface: "#FFFBF6", accent: "#E8467C" },
    { font: "poster", cards: "outline", backdrop: "halftone" },
  ),
  blueprint: preset(
    "blueprint",
    "Blueprint",
    "White lines on blue",
    { background: "#1F4E8C", ink: "#EEF4FF", surface: "#245AA0", accent: "#EEF4FF" },
    { font: "technical", corners: "sharp", cards: "outline", backdrop: "grid" },
  ),
  gallery: preset(
    "gallery",
    "Gallery",
    "Stark white, nothing extra",
    { background: "#FFFFFF", ink: "#111111", surface: "#FFFFFF", accent: "#111111" },
    { font: "plain", corners: "sharp", cards: "raised", align: "left" },
  ),
};

export const PRESET_LIST: readonly Preset[] = PRESET_IDS.map((id) => PRESETS[id]);

export type FontPair = {
  id: FontPairId;
  name: string;
  /** CSS font-family for titles and section headers. */
  display: string;
  weight: number;
  tracking: string;
};

/**
 * Titles change font; reading text is always IBM Plex Sans. Files: styles.css.
 * Emoji fonts come before the generic family, so emojis draw in color on
 * every system instead of a black-and-white symbol font.
 */
export const FONT_PAIRS: Record<FontPairId, FontPair> = {
  editorial: {
    id: "editorial",
    name: "Editorial",
    display: '"Instrument Serif", ui-serif, Georgia, "Times New Roman", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif',
    weight: 400,
    tracking: "-0.03em",
  },
  bookish: {
    id: "bookish",
    name: "Bookish",
    display: '"Newsreader", ui-serif, Georgia, "Times New Roman", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif',
    weight: 400,
    tracking: "-0.025em",
  },
  warm: {
    id: "warm",
    name: "Warm",
    display: '"Fraunces", ui-serif, Georgia, "Times New Roman", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", serif',
    weight: 400,
    tracking: "-0.03em",
  },
  grotesk: {
    id: "grotesk",
    name: "Grotesk",
    display: '"Space Grotesk", ui-sans-serif, system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
    weight: 500,
    tracking: "-0.035em",
  },
  poster: {
    id: "poster",
    name: "Poster",
    display: '"Bricolage Grotesque", ui-sans-serif, system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
    weight: 600,
    tracking: "-0.035em",
  },
  technical: {
    id: "technical",
    name: "Technical",
    display: '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, Consolas, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", monospace',
    weight: 400,
    tracking: "-0.02em",
  },
  plain: {
    id: "plain",
    name: "Plain",
    display: '"IBM Plex Sans", ui-sans-serif, system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif',
    weight: 600,
    tracking: "-0.03em",
  },
};

export const CORNER_RADII: Record<Corners, Record<"sm" | "md" | "lg" | "xl" | "2xl", string>> = {
  sharp: { sm: "0.125rem", md: "0.25rem", lg: "0.375rem", xl: "0.5rem", "2xl": "0.625rem" },
  soft: { sm: "0.375rem", md: "0.625rem", lg: "1rem", xl: "1.5rem", "2xl": "2rem" },
  round: { sm: "0.5rem", md: "1rem", lg: "1.5rem", xl: "2rem", "2xl": "2.5rem" },
};

// ---------- palettes from a logo

export type SuggestedPalette = { name: "Light" | "Tinted" | "Dark"; palette: Palette };

type Lab = { L: number; a: number; b: number };

/** k-means in OKLab: the logo's main colors and how much of it each covers. */
function clusterColors(labs: readonly Lab[], k: number): { center: Lab; share: number }[] {
  const sorted = [...labs].sort((x, y) => x.L - y.L);
  let centers = Array.from(
    { length: k },
    (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)]!,
  );
  let counts: number[] = [];
  for (let round = 0; round < 12; round += 1) {
    const sums = centers.map(() => ({ L: 0, a: 0, b: 0, n: 0 }));
    for (const lab of labs) {
      let best = 0;
      let bestDistance = Infinity;
      centers.forEach((center, index) => {
        const distance =
          (lab.L - center.L) ** 2 + (lab.a - center.a) ** 2 + (lab.b - center.b) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      });
      const sum = sums[best]!;
      sum.L += lab.L;
      sum.a += lab.a;
      sum.b += lab.b;
      sum.n += 1;
    }
    counts = sums.map((sum) => sum.n);
    centers = sums.map((sum, index) =>
      sum.n ? { L: sum.L / sum.n, a: sum.a / sum.n, b: sum.b / sum.n } : centers[index]!,
    );
  }
  return centers.map((center, index) => ({ center, share: (counts[index] ?? 0) / labs.length }));
}

/**
 * Three palettes built around a logo's brand color (its most colorful
 * substantial cluster; a black-and-white logo gives neutral palettes). The
 * readability guard still applies when one is used, like any custom colors.
 */
export function paletteFromPixels(
  pixels: readonly (readonly [number, number, number])[],
): SuggestedPalette[] {
  if (pixels.length === 0) return [];
  const labs = pixels.map(([r, g, b]) => hexToOklab(rgbToHex({ r, g, b })));
  const clusters = clusterColors(labs, Math.min(5, labs.length));
  const chroma = (lab: Lab) => Math.hypot(lab.a, lab.b);
  const colorful = clusters
    .filter((cluster) => cluster.share >= 0.03 && chroma(cluster.center) > 0.04)
    .sort((x, y) => chroma(y.center) * Math.sqrt(y.share) - chroma(x.center) * Math.sqrt(x.share));
  const darkest = [...clusters].sort((x, y) => x.center.L - y.center.L)[0]!;
  const brand = oklabToHex((colorful[0] ?? darkest).center);
  const { C, h } = hexToOklch(brand);
  const tint = colorful.length > 0 ? C : 0;
  const color = (L: number, c: number) => oklchToHex({ L, C: c, h });
  const darkInk = color(0.23, Math.min(tint * 0.55, 0.08));
  return [
    {
      name: "Light",
      palette: {
        background: color(0.97, Math.min(tint * 0.12, 0.018)),
        ink: darkInk,
        surface: color(0.995, Math.min(tint * 0.05, 0.008)),
        accent: colorful.length > 0 ? brand : darkInk,
      },
    },
    {
      name: "Tinted",
      palette: {
        background: color(0.92, Math.min(tint * 0.4, 0.06)),
        ink: color(0.21, Math.min(tint * 0.65, 0.09)),
        surface: color(0.975, Math.min(tint * 0.15, 0.025)),
        accent: colorful.length > 0 ? brand : darkInk,
      },
    },
    {
      name: "Dark",
      palette: {
        background: color(0.2, Math.min(tint * 0.35, 0.05)),
        ink: color(0.95, Math.min(tint * 0.08, 0.02)),
        surface: color(0.26, Math.min(tint * 0.35, 0.05)),
        accent:
          colorful.length > 0 ? color(Math.max(hexToOklch(brand).L, 0.74), C) : color(0.95, 0),
      },
    },
  ];
}

// ---------- validation

function oneOf<T extends string>(list: readonly T[], value: unknown): T | undefined {
  return list.includes(value as T) ? (value as T) : undefined;
}

function cleanHex(value: unknown): Hex | null {
  if (typeof value !== "string") return null;
  const upper = value.trim().toUpperCase();
  const withHash = upper.startsWith("#") ? upper : `#${upper}`;
  return isHex6(withHash) ? withHash : null;
}

function cleanPalette(value: unknown): Palette | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const palette = {} as Palette;
  for (const key of PALETTE_KEYS) {
    const hex = cleanHex(raw[key]);
    if (!hex) return undefined;
    palette[key] = hex;
  }
  return palette;
}

function samePalette(a: Palette, b: Palette): boolean {
  return PALETTE_KEYS.every((key) => a[key] === b[key]);
}

/**
 * Untrusted input (a save request, a stored row) into a theme: known keys
 * only, every value an allowed word or a strict `#RRGGBB`. Settings equal to
 * the preset's own are dropped, so only real changes are stored.
 */
export function sanitizeTheme(input: unknown): ThemeSettings {
  if (!input || typeof input !== "object") return { ...DEFAULT_THEME };
  const raw = input as Record<string, unknown>;
  const presetId = oneOf(PRESET_IDS, raw.preset) ?? "paper";
  const base = PRESETS[presetId];
  const theme: ThemeSettings = { v: THEME_VERSION, preset: presetId };

  const palette = cleanPalette(raw.palette);
  if (palette && !samePalette(palette, base.palette)) theme.palette = palette;

  const font = oneOf(FONT_PAIR_IDS, raw.font);
  if (font && font !== base.font) theme.font = font;
  const corners = oneOf(CORNERS, raw.corners);
  if (corners && corners !== base.corners) theme.corners = corners;
  const cards = oneOf(CARD_STYLES, raw.cards);
  if (cards && cards !== base.cards) theme.cards = cards;
  const backdrop = oneOf(BACKDROPS, raw.backdrop);
  if (backdrop && backdrop !== base.backdrop) theme.backdrop = backdrop;
  const align = oneOf(HEADER_ALIGNS, raw.align);
  if (align && align !== base.align) theme.align = align;
  const media = oneOf(HEADER_MEDIA, raw.media);
  if (media && media !== base.media) theme.media = media;

  const banner = sanitizeBanner(raw.banner);
  if (banner) theme.banner = banner;
  const logoCrop = sanitizeCropSetting(raw.logoCrop);
  if (logoCrop) theme.logoCrop = logoCrop;
  if (raw.hideBranding === true) theme.hideBranding = true;
  return theme;
}

/** The page photo's settings: allowed words only, defaults left out. */
export function sanitizeBanner(value: unknown): BannerSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  if (!isImageId(raw.imageId)) return undefined;
  const banner: BannerSettings = { imageId: raw.imageId, focus: sanitizeFocus(raw.focus) };
  const ratio = sanitizeRatio(raw.ratio);
  if (ratio) banner.ratio = ratio;
  // An area is drawn from the photo's ratio, so it needs one.
  const crop = ratio ? sanitizeCrop(raw.crop) : undefined;
  if (crop) banner.crop = crop;
  const display = oneOf(BANNER_DISPLAYS, raw.display);
  if (display && display !== "banner") banner.display = display;
  const height = oneOf(BANNER_HEIGHTS, raw.height);
  if (height && height !== "medium") banner.height = height;
  const fade = oneOf(BANNER_FADES, raw.fade);
  if (fade && fade !== "soft") banner.fade = fade;
  const tint = oneOf(BANNER_TINTS, raw.tint);
  if (tint && tint !== "light") banner.tint = tint;
  if (raw.blur === true) banner.blur = true;
  return banner;
}

/** A focus percentage (0–100, whole numbers), or an older page's word. */
export function sanitizeFocus(value: unknown): BannerFocus {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(100, Math.max(0, Math.round(value)));
  }
  if (typeof value === "string" && value in LEGACY_FOCUS) return LEGACY_FOCUS[value];
  return BANNER_FOCUS_DEFAULT;
}

/** A stored `creations.theme` value (JSON text) back into a theme. */
export function parseTheme(value: unknown): ThemeSettings {
  if (typeof value !== "string") return sanitizeTheme(value);
  if (value.length > THEME_JSON_MAX) return { ...DEFAULT_THEME };
  try {
    return sanitizeTheme(JSON.parse(value));
  } catch {
    return { ...DEFAULT_THEME };
  }
}

/** The theme as JSON text for storage, or null when it is too large to keep. */
export function serializeTheme(theme: ThemeSettings): string {
  const text = JSON.stringify(sanitizeTheme(theme));
  return text.length <= THEME_JSON_MAX ? text : JSON.stringify(DEFAULT_THEME);
}

/** Drops whatever the plan doesn't include; the stored theme keeps it. */
export function applyEntitlements(theme: ThemeSettings, entitlements: Entitlements): ThemeSettings {
  const result: ThemeSettings = { ...theme };
  if (!entitlements.customColors) delete result.palette;
  if (!entitlements.allFonts) delete result.font;
  if (!entitlements.banner) delete result.banner;
  // A photo behind the whole page falls back to the banner, never a broken page.
  if (result.banner?.display === "page" && !entitlements.pagePhoto) {
    const { display: _page, tint: _tint, blur: _blur, ...rest } = result.banner;
    result.banner = rest;
  }
  if (!entitlements.hideBranding) delete result.hideBranding;
  return result;
}

// ---------- resolving a theme into tokens

/** Body text and secondary text must reach this on every surface they sit on. */
export const TEXT_CONTRAST = 4.5;
/** Buttons, icons and focus rings (non-text contrast). */
export const UI_CONTRAST = 3;

type Derived = { colors: ThemeColors; adjusted: (keyof Palette)[] };

/** The full token set from four seed colors, with readability enforced. */
export function deriveColors(palette: Palette): Derived {
  const { background } = palette;
  const dark = isDark(background);
  const adjusted: (keyof Palette)[] = [];

  // Text first against the page, then cards against the text: a card color
  // far from the page (yellow cards on purple) is moved to a shade the same
  // text reads on, since no single text color could serve both.
  const ink = ensureContrast(palette.ink, [background], TEXT_CONTRAST);
  if (ink.adjusted) adjusted.push("ink");
  const foreground = ink.color;
  const card = ensureContrast(palette.surface, [foreground], TEXT_CONTRAST);
  if (card.adjusted) adjusted.push("surface");
  const surface = card.color;

  let mutedForeground = foreground;
  for (let t = 0.5; t >= 0; t -= 0.02) {
    const candidate = mix(foreground, background, t);
    if (
      contrastRatio(candidate, background) >= TEXT_CONTRAST + 0.1 &&
      contrastRatio(candidate, surface) >= TEXT_CONTRAST + 0.1
    ) {
      mutedForeground = candidate;
      break;
    }
  }

  const accent = ensureContrast(palette.accent, [background, surface], UI_CONTRAST);
  if (accent.adjusted) adjusted.push("accent");
  // The text color always works on both grounds, so it is the last resort.
  const primary =
    minContrast(accent.color, [background, surface]) >= UI_CONTRAST ? accent.color : foreground;
  const primaryForeground = pickReadable(
    primary,
    [surface, background, foreground, "#FFFFFF", "#111111", "#000000"],
    TEXT_CONTRAST,
  );

  const secondary = mix(background, foreground, dark ? 0.1 : 0.06);
  return {
    colors: {
      background,
      foreground,
      card: surface,
      cardForeground: foreground,
      muted: mix(background, foreground, dark ? 0.06 : 0.04),
      mutedForeground,
      border: mix(surface, foreground, dark ? 0.2 : 0.13),
      input: mix(surface, foreground, dark ? 0.26 : 0.17),
      primary,
      primaryForeground,
      secondary,
      secondaryForeground: foreground,
      accent: secondary,
      accentForeground: foreground,
      ring: foreground,
      well: mix(surface, foreground, dark ? 0.12 : 0.085),
    },
    adjusted,
  };
}

type BackdropStyle = {
  image: string;
  size: string;
  /** The strongest color the pattern puts behind text, for the readability check. */
  mark: Hex | null;
};

function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Rounded for CSS, so tiny strengths don't print as long decimals. */
function alpha(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Print-style backgrounds, drawn by Identicuz from the theme's own colors.
 * `strength` (0–1) scales how visible the pattern is; resolveTheme lowers it
 * when the full pattern would leave text short of its contrast.
 */
function backdropStyle(
  backdrop: Backdrop,
  colors: ThemeColors,
  accent: Hex,
  strength = 1,
): BackdropStyle {
  const bg = colors.background;
  const ink = colors.foreground;
  switch (backdrop) {
    case "gradient": {
      const top = mix(bg, accent, 0.14 * strength);
      return { image: `linear-gradient(180deg, ${top} 0px, ${bg} 560px)`, size: "auto", mark: top };
    }
    case "dots": {
      const a = alpha(0.1 * strength);
      return {
        image: `radial-gradient(${rgba(ink, a)} 1px, transparent 1.5px)`,
        size: "18px 18px",
        mark: mix(bg, ink, a),
      };
    }
    case "grid": {
      const a = alpha(0.07 * strength);
      return {
        image: `linear-gradient(${rgba(ink, a)} 1px, transparent 1px), linear-gradient(90deg, ${rgba(ink, a)} 1px, transparent 1px)`,
        size: "28px 28px",
        mark: mix(bg, ink, a),
      };
    }
    case "halftone": {
      const a = alpha(0.24 * strength);
      return {
        image: `linear-gradient(180deg, transparent 0px, ${bg} 420px), radial-gradient(circle, ${rgba(accent, a)} 1.6px, transparent 1.9px)`,
        size: "100% 100%, 11px 11px",
        mark: mix(bg, accent, a),
      };
    }
    case "grain": {
      const a = alpha(0.09 * strength);
      return {
        image: svgUrl(
          `<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .6 0'/></filter><rect width='100%' height='100%' filter='url(#n)' fill='${ink}' opacity='${a}'/></svg>`,
        ),
        size: "180px 180px",
        mark: mix(bg, ink, a),
      };
    }
    case "marks": {
      const a = alpha(0.07 * strength);
      return {
        image: svgUrl(
          `<svg xmlns='http://www.w3.org/2000/svg' width='88' height='88'><g fill='${ink}' fill-opacity='${a}' fill-rule='evenodd'><path d='M10 10h14v14H10zM13 13v8h8v-8z'/><path d='M15 15h4v4h-4z'/><path d='M54 54h14v14H54zM57 57v8h8v-8z'/><path d='M59 59h4v4h-4z'/></g></svg>`,
        ),
        size: "88px 88px",
        mark: mix(bg, ink, a),
      };
    }
    default:
      return { image: "none", size: "auto", mark: null };
  }
}

/** Pattern strengths tried, strongest first; 0 always passes (no visible marks). */
const PATTERN_STRENGTHS = [1, 0.7, 0.45, 0.25, 0];

/** Card edge and hover shadows, tinted with the theme's ink. */
function shadows(cards: CardStyle, ink: Hex, dark: boolean): { rest: string; hover: string } {
  const none = "0 0 #0000";
  if (cards === "plain") return { rest: none, hover: none };
  if (cards === "outline") {
    return {
      rest: `0px 0px 0px 1px ${rgba(ink, dark ? 0.3 : 0.24)}`,
      hover: `0px 0px 0px 1px ${rgba(ink, dark ? 0.55 : 0.5)}`,
    };
  }
  const drop = dark ? "#000000" : ink;
  if (cards === "raised") {
    return {
      rest: `0px 0px 0px 1px ${rgba(ink, dark ? 0.12 : 0.06)}, 0px 2px 4px -1px ${rgba(drop, dark ? 0.4 : 0.08)}, 0px 10px 24px -6px ${rgba(drop, dark ? 0.45 : 0.14)}`,
      hover: `0px 0px 0px 1px ${rgba(ink, dark ? 0.18 : 0.1)}, 0px 4px 8px -2px ${rgba(drop, dark ? 0.45 : 0.1)}, 0px 16px 32px -8px ${rgba(drop, dark ? 0.5 : 0.18)}`,
    };
  }
  return {
    rest: `0px 0px 0px 1px ${rgba(ink, dark ? 0.12 : 0.08)}, 0px 1px 2px -1px ${rgba(drop, dark ? 0.4 : 0.06)}, 0px 2px 8px 0px ${rgba(drop, dark ? 0.25 : 0.04)}`,
    hover: `0px 0px 0px 1px ${rgba(ink, dark ? 0.18 : 0.12)}, 0px 2px 8px -1px ${rgba(drop, dark ? 0.45 : 0.08)}, 0px 8px 20px 0px ${rgba(drop, dark ? 0.3 : 0.06)}`,
  };
}

export type ResolvedTheme = {
  /** The settings in effect (after the plan's limits). */
  settings: ThemeSettings;
  presetId: PresetId;
  palette: Palette;
  colors: ThemeColors;
  scheme: "light" | "dark";
  font: FontPair;
  corners: Corners;
  cards: CardStyle;
  backdrop: Backdrop;
  align: HeaderAlign;
  media: HeaderMedia;
  banner: BannerSettings | null;
  /** The logo's visible area, if one was chosen. */
  logoCrop: CropSetting | null;
  /** The page photo as drawn, with every default filled in (null without one). */
  photo: ResolvedPhoto | null;
  /** Show "Powered by Identicuz". */
  branding: boolean;
  /** Seed colors moved to keep the page readable. */
  adjusted: (keyof Palette)[];
  /** Every color text sits on: background, cards, the pattern's strongest mark. */
  grounds: Hex[];
  /** QR colors that match the page and still scan well. */
  qr: { fg: Hex; bg: Hex };
  /** CSS custom properties for the page's wrapper (see ThemeScope). */
  vars: Record<string, string>;
};

export type ResolvedPhoto = {
  imageId: string;
  display: BannerDisplay;
  focus: BannerFocus;
  /** The visible area (none behind the whole page, where it can't be set). */
  crop: ImageCrop | null;
  /** Width over height, when known. */
  ratio: number | null;
  height: BannerHeight;
  fade: BannerFade;
  blur: boolean;
  /** Whole page: how strongly the page's color covers the photo (0–1). */
  scrim: number;
};

/**
 * The lightest tint tried over a whole-page photo, and the strongest. A fully
 * opaque tint (the page's own color) always passes; it is only reached with
 * mid-tone page colors, where the studio suggests a lighter or darker one.
 */
const SCRIM_MIN = 0.4;
const SCRIM_MAX = 1;
/** Above this the photo is mostly hidden (the studio says so). */
export const SCRIM_HIDES_PHOTO = 0.9;
/**
 * Banner heights, from the page's width only: viewport height units change
 * as a phone's browser bars slide in and out, which made the photo resize
 * (and crop differently) while scrolling. `share` is the height as a share
 * of the width, with floors and caps in pixels.
 */
const PHOTO_HEIGHTS: Record<BannerHeight, { min: number; share: number; max: number }> = {
  short: { min: 180, share: 50, max: 320 },
  medium: { min: 220, share: 75, max: 480 },
  tall: { min: 280, share: 100, max: 640 },
};

/**
 * The banner's height as CSS. Never taller than the photo at full width (a
 * taller frame would crop its sides instead), so on a phone the whole photo
 * usually shows; on wide screens the cap applies and the focus picks the band.
 * --page-vw is 1% of the page's width (the studio preview sets its own).
 */
export function photoHeight(height: BannerHeight, ratio: number | null): string {
  const { min, share, max } = PHOTO_HEIGHTS[height];
  const vw = "var(--page-vw, 1vw)";
  const fromWidth = `calc(${vw} * ${share})`;
  const value = ratio
    ? `min(${fromWidth}, calc(${vw} * ${Math.round((100 / ratio) * 100) / 100}))`
    : fromWidth;
  return `clamp(${min}px, ${value}, ${max}px)`;
}

/** The banner's height in pixels for a page this wide (the studio's crop guide). */
export function photoHeightPx(height: BannerHeight, ratio: number | null, width: number): number {
  const { min, share, max } = PHOTO_HEIGHTS[height];
  const value = Math.min((width * share) / 100, ratio ? width / ratio : Infinity);
  return Math.min(max, Math.max(min, value));
}

/** Text over a whole-page photo aims this high on the page color. */
const PHOTO_TEXT_CONTRAST = 12;
/** "Strong" tint: this much more than the minimum that keeps text readable. */
const SCRIM_STRONG = 0.15;

/**
 * The tint over a whole-page photo. The photo could be anything, so the
 * check is against its two extremes, pure black and pure white: the tint is
 * the smallest that keeps text and secondary text at 4.5:1 over both.
 * Returns the tint and the two colors text may then sit on.
 */
function photoScrim(colors: ThemeColors, tint: BannerTint): { scrim: number; grounds: Hex[] } {
  const over = (alpha: number) => [
    overlay("#000000", colors.background, alpha),
    overlay("#FFFFFF", colors.background, alpha),
  ];
  let scrim = SCRIM_MAX;
  for (let step = 0; SCRIM_MIN + step * 0.01 <= SCRIM_MAX + 1e-9; step += 1) {
    const alpha = SCRIM_MIN + step * 0.01;
    const grounds = over(alpha);
    // The accent only appears filled, under its own readable label, so the
    // photo check is about text.
    if (
      minContrast(colors.foreground, grounds) >= TEXT_CONTRAST &&
      minContrast(colors.mutedForeground, grounds) >= TEXT_CONTRAST
    ) {
      scrim = alpha;
      break;
    }
  }
  if (tint === "strong") scrim = Math.min(SCRIM_MAX, scrim + SCRIM_STRONG);
  scrim = Math.round(scrim * 100) / 100;
  return { scrim, grounds: over(scrim) };
}

/** QR scanners want dark modules on a light ground with clear contrast. */
const QR_CONTRAST = 4;
const QR_FALLBACK = { fg: "#1A1814", bg: "#FFFFFF" };

function qrColors(colors: ThemeColors): { fg: Hex; bg: Hex } {
  const { background, foreground } = colors;
  if (isDark(background)) {
    return contrastRatio(background, "#FFFFFF") >= QR_CONTRAST
      ? { fg: background, bg: "#FFFFFF" }
      : QR_FALLBACK;
  }
  if (contrastRatio(foreground, background) >= QR_CONTRAST)
    return { fg: foreground, bg: background };
  return contrastRatio(foreground, "#FFFFFF") >= QR_CONTRAST
    ? { fg: foreground, bg: "#FFFFFF" }
    : QR_FALLBACK;
}

export function resolveTheme(
  input: ThemeSettings = DEFAULT_THEME,
  entitlements: Entitlements = FREE_ENTITLEMENTS,
): ResolvedTheme {
  const settings = applyEntitlements(sanitizeTheme(input), entitlements);
  const base = PRESETS[settings.preset];
  const palette = settings.palette ?? base.palette;
  const cards = settings.cards ?? base.cards;
  const backdrop = settings.backdrop ?? base.backdrop;
  const font = FONT_PAIRS[settings.font ?? base.font];

  const derived =
    !settings.palette && base.tokens
      ? { colors: { ...base.tokens }, adjusted: [] as (keyof Palette)[] }
      : deriveColors(palette);
  const colors = derived.colors;

  // Text must stay readable on the pattern's strongest marks too: shade the
  // text if that is enough, otherwise fade the pattern until it is.
  let pattern = backdropStyle(backdrop, colors, colors.primary);
  let grounds = [colors.background, colors.card];
  for (const strength of PATTERN_STRENGTHS) {
    pattern = backdropStyle(backdrop, colors, colors.primary, strength);
    if (!pattern.mark) break;
    const candidate = [colors.background, colors.card, pattern.mark];
    const text = ensureContrast(colors.foreground, candidate, TEXT_CONTRAST).color;
    const muted = ensureContrast(colors.mutedForeground, candidate, TEXT_CONTRAST).color;
    if (
      minContrast(text, candidate) >= TEXT_CONTRAST &&
      minContrast(muted, candidate) >= TEXT_CONTRAST
    ) {
      grounds = candidate;
      colors.foreground = text;
      colors.cardForeground = text;
      colors.mutedForeground = muted;
      break;
    }
  }

  // The page photo. Behind the whole page, text sits on the photo under a
  // tint of the page's color; the pattern is hidden beneath the photo.
  let photo: ResolvedPhoto | null = null;
  if (settings.banner) {
    const banner = settings.banner;
    const display = banner.display ?? "banner";
    photo = {
      imageId: banner.imageId,
      display,
      focus: banner.focus,
      crop: display === "page" ? null : (banner.crop ?? null),
      ratio: banner.ratio ?? null,
      height: banner.height ?? "medium",
      fade: banner.fade ?? "soft",
      blur: display === "page" && banner.blur === true,
      scrim: 0,
    };
    if (display === "page") {
      // Over a photo, text needs headroom: its strongest shades (same hue),
      // so the tint can stay light enough for the photo to show.
      // Secondary text takes the same strong color (it still differs by size
      // and weight): a paler shade would need a much heavier tint.
      const solid = [colors.background, colors.card];
      colors.foreground = ensureContrast(colors.foreground, solid, PHOTO_TEXT_CONTRAST).color;
      colors.cardForeground = colors.foreground;
      colors.mutedForeground = colors.foreground;
      const tinted = photoScrim(colors, banner.tint ?? "light");
      photo.scrim = tinted.scrim;
      const onPhoto = [colors.background, colors.card, ...tinted.grounds];
      // Only needed if even the strongest tint falls short (derived tokens never do).
      colors.foreground = ensureContrast(colors.foreground, onPhoto, TEXT_CONTRAST).color;
      colors.cardForeground = colors.foreground;
      colors.mutedForeground = ensureContrast(colors.mutedForeground, onPhoto, TEXT_CONTRAST).color;
      grounds = [colors.background, colors.card, ...tinted.grounds];
      pattern = { image: "none", size: "auto", mark: null };
    }
  }

  const dark = isDark(colors.background);
  const shadow = shadows(cards, colors.foreground, dark);
  const transparentCards = cards === "outline" || cards === "plain";
  const radii = CORNER_RADII[settings.corners ?? base.corners];

  const vars: Record<string, string> = {
    "--color-background": colors.background,
    "--color-foreground": colors.foreground,
    "--color-card": transparentCards ? "transparent" : colors.card,
    "--color-card-foreground": colors.cardForeground,
    "--color-muted": colors.muted,
    "--color-muted-foreground": colors.mutedForeground,
    "--color-border": colors.border,
    "--color-input": colors.input,
    "--color-primary": colors.primary,
    "--color-primary-foreground": colors.primaryForeground,
    "--color-secondary": colors.secondary,
    "--color-secondary-foreground": colors.secondaryForeground,
    "--color-accent": colors.accent,
    "--color-accent-foreground": colors.accentForeground,
    "--color-ring": colors.ring,
    "--color-well": colors.well,
    "--font-display": font.display,
    "--tracking-display": font.tracking,
    "--page-display-weight": String(font.weight),
    "--radius-sm": radii.sm,
    "--radius-md": radii.md,
    "--radius-lg": radii.lg,
    "--radius-xl": radii.xl,
    "--radius-2xl": radii["2xl"],
    "--page-shadow-border": shadow.rest,
    "--page-shadow-border-hover": shadow.hover,
    "--page-backdrop": pattern.image,
    "--page-backdrop-size": pattern.size,
  };
  if (photo?.display === "page") vars["--page-photo-scrim"] = String(photo.scrim);
  if (photo?.display === "banner") {
    vars["--page-photo-height"] = photoHeight(photo.height, photo.ratio);
    vars["--page-photo-fade"] = photo.fade === "crisp" ? "72%" : "40%";
  }

  return {
    settings,
    presetId: base.id,
    palette,
    colors,
    scheme: dark ? "dark" : "light",
    font,
    corners: settings.corners ?? base.corners,
    cards,
    backdrop,
    align: settings.align ?? base.align,
    media: settings.media ?? base.media,
    banner: settings.banner ?? null,
    logoCrop: settings.logoCrop ?? null,
    photo,
    branding: !settings.hideBranding,
    adjusted: derived.adjusted,
    grounds,
    qr: qrColors(colors),
    vars,
  };
}
