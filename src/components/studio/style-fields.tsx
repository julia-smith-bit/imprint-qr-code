import { useId, useMemo, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  ImagePlus,
  LayoutDashboard,
  LayoutGrid,
  RotateCcw,
  Rows3,
  Sparkles,
  X,
} from "lucide-react";
import { ThemeScope } from "@/components/page-theme";
import { useResolvedTheme } from "@/components/page-theme-context";
import { ChoiceTiles, type ChoiceOption } from "@/components/studio/choice-tiles";
import { TILE_FOCUS, optionClass } from "@/components/studio/option-styles";
import { FoldSection } from "@/components/studio/fold-section";
import {
  BannerHeightGlyph,
  BlurGlyph,
  CardGlyph,
  CornersGlyph,
  FadeGlyph,
  LogoFrameGlyph,
  PhotoDisplayGlyph,
  TintGlyph,
} from "@/components/studio/studio-glyphs";
import { ThemeColorField } from "@/components/studio/color-field";
import { CropEditor, type CropFrame } from "@/components/studio/crop-editor";
import { coverArea, measureRatio, ratioFor, type MeasuredRatio } from "@/lib/crop";
import { latestOnly } from "@/lib/latest-only";
import { NO_BANNER, imagePreview, type StyleDraft } from "@/components/studio/drafts";
import { ImageInput, useImagePicker } from "@/components/studio/image-drop";
import { Button } from "@/components/ui/button";
import { BANNER_UPLOAD, type PageLayout } from "@/lib/creations";
import { samplePixels } from "@/lib/qr-client";
import {
  BACKDROPS,
  FONT_PAIRS,
  FONT_PAIR_IDS,
  PRESETS,
  PRESET_LIST,
  SCRIM_HIDES_PHOTO,
  paletteFromPixels,
  photoHeightPx,
  resolveTheme,
  sanitizeTheme,
  type Backdrop,
  type BannerDisplay,
  type BannerFade,
  type BannerHeight,
  type BannerTint,
  type CardStyle,
  type Corners,
  type HeaderAlign,
  type HeaderMedia,
  type Palette,
  type PresetId,
  type ResolvedTheme,
  type SuggestedPalette,
  type ThemeSettings,
} from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Each preset as it looks untouched, for the gallery. */
const PRESET_THEMES: Record<PresetId, ResolvedTheme> = Object.fromEntries(
  PRESET_LIST.map((preset) => [preset.id, resolveTheme({ v: 1, preset: preset.id })]),
) as Record<PresetId, ResolvedTheme>;

const CORNER_OPTIONS: readonly ChoiceOption<Corners>[] = [
  { value: "sharp", label: "Sharp", icon: <CornersGlyph radius="sharp" /> },
  { value: "soft", label: "Soft", icon: <CornersGlyph radius="soft" /> },
  { value: "round", label: "Round", icon: <CornersGlyph radius="round" /> },
];

const CARD_OPTIONS: readonly ChoiceOption<CardStyle>[] = [
  { value: "filled", label: "Filled", icon: <CardGlyph style="filled" /> },
  { value: "outline", label: "Outline", icon: <CardGlyph style="outline" /> },
  { value: "raised", label: "Raised", icon: <CardGlyph style="raised" /> },
  { value: "plain", label: "Plain", icon: <CardGlyph style="plain" /> },
];

const ALIGN_OPTIONS: readonly ChoiceOption<HeaderAlign>[] = [
  { value: "center", label: "Center", icon: <AlignCenter /> },
  { value: "left", label: "Left", icon: <AlignLeft /> },
];

const MEDIA_OPTIONS: readonly ChoiceOption<HeaderMedia>[] = [
  { value: "card", label: "Card", icon: <LogoFrameGlyph frame="card" /> },
  { value: "circle", label: "Circle", icon: <LogoFrameGlyph frame="circle" /> },
  { value: "plain", label: "No frame", icon: <LogoFrameGlyph frame="plain" /> },
];

const DISPLAY_OPTIONS: readonly ChoiceOption<BannerDisplay>[] = [
  { value: "banner", label: "Banner", icon: <PhotoDisplayGlyph display="banner" /> },
  { value: "page", label: "Whole page", icon: <PhotoDisplayGlyph display="page" /> },
  { value: "framed", label: "Framed", icon: <PhotoDisplayGlyph display="framed" /> },
];

const DISPLAY_HINTS: Record<BannerDisplay, string> = {
  banner: "Optional. Full width across the top, fading into the page below.",
  page: "Optional. Fills the page behind everything, under a tint that keeps text readable.",
  framed: "Optional. A rounded photo above the title, inside the page column.",
};

const HEIGHT_OPTIONS: readonly ChoiceOption<BannerHeight>[] = [
  { value: "short", label: "Short", icon: <BannerHeightGlyph height="short" /> },
  { value: "medium", label: "Medium", icon: <BannerHeightGlyph height="medium" /> },
  { value: "tall", label: "Tall", icon: <BannerHeightGlyph height="tall" /> },
];

const FADE_OPTIONS: readonly ChoiceOption<BannerFade>[] = [
  { value: "soft", label: "Soft", icon: <FadeGlyph fade="soft" /> },
  { value: "crisp", label: "Crisp", icon: <FadeGlyph fade="crisp" /> },
];

const TINT_OPTIONS: readonly ChoiceOption<BannerTint>[] = [
  { value: "light", label: "Light", icon: <TintGlyph tint="light" /> },
  { value: "strong", label: "Strong", icon: <TintGlyph tint="strong" /> },
];

const BLUR_OPTIONS: readonly ChoiceOption<"off" | "soft">[] = [
  { value: "off", label: "Off", icon: <BlurGlyph blur="off" /> },
  { value: "soft", label: "Soft", icon: <BlurGlyph blur="soft" /> },
];

const LAYOUT_OPTIONS: readonly ChoiceOption<PageLayout>[] = [
  { value: "simple", label: "Simple", hint: "Label and address", icon: <Rows3 /> },
  { value: "visual", label: "Visual", hint: "Cover image cards", icon: <LayoutGrid /> },
  { value: "bento", label: "Bento", hint: "Mixed-size tiles", icon: <LayoutDashboard /> },
];

/** Contact pages: rows or tiles (cover cards don't suit phone and email rows). */
const CONTACT_LAYOUT_OPTIONS: readonly ChoiceOption<PageLayout>[] = [
  { value: "simple", label: "List", hint: "One row each", icon: <Rows3 /> },
  { value: "bento", label: "Bento", hint: "Mixed-size tiles", icon: <LayoutDashboard /> },
];

const LAYOUT_SUMMARIES: Record<PageLayout, string> = {
  simple: "Simple: label and address",
  visual: "Visual: cover image cards",
  bento: "Bento: mixed-size tiles",
};

/** Names for the folded summaries. */
const CORNER_NAMES: Record<Corners, string> = { sharp: "Sharp", soft: "Soft", round: "Round" };
const CARD_NAMES: Record<CardStyle, string> = {
  filled: "filled",
  outline: "outlined",
  raised: "raised",
  plain: "plain",
};
const MEDIA_NAMES: Record<HeaderMedia, string> = {
  card: "logo on a card",
  circle: "logo in a circle",
  plain: "logo without a frame",
};

const BACKDROP_LABELS: Record<Backdrop, string> = {
  solid: "Solid",
  gradient: "Gradient",
  grain: "Grain",
  dots: "Dots",
  grid: "Grid",
  halftone: "Halftone",
  marks: "Marks",
};

const COLOR_FIELDS: readonly { key: keyof Palette; label: string }[] = [
  { key: "background", label: "Background" },
  { key: "ink", label: "Text" },
  { key: "surface", label: "Cards" },
  { key: "accent", label: "Accent" },
];

const ADJUSTED_NAMES: Record<keyof Palette, string> = {
  background: "background",
  ink: "text",
  surface: "card",
  accent: "accent",
};

/** Four tiny swatches: the page's colors, for the folded Colors section. */
function PaletteSwatches({ palette }: { palette: Palette }) {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {COLOR_FIELDS.map(({ key }) => (
        <span
          key={key}
          className="size-3 rounded-sm ring-1 ring-foreground/15"
          style={{ backgroundColor: palette[key] }}
        />
      ))}
    </span>
  );
}

/**
 * The Style tab: how the page looks. A preset first, then curated changes on
 * top of it. Every change goes through sanitizeTheme (only real changes are
 * kept) and the preview shows the result live; readability is enforced by
 * the theme itself, here and when the page is shown.
 */
export function StyleFields({
  style,
  onStyle,
  layout,
  onLayout,
  pageKind = "links",
  logoSrc,
  sampleTitle,
}: {
  style: StyleDraft;
  onStyle: (update: (style: StyleDraft) => StyleDraft) => void;
  /** How links show (on a Link Hub, the view visitors start with). */
  layout?: PageLayout;
  onLayout?: (layout: PageLayout) => void;
  /** Contact pages offer a list or tiles only. */
  pageKind?: "links" | "contact";
  /** The page's logo, for "From my logo". */
  logoSrc: string | null;
  /** The page title, shown in each font. */
  sampleTitle: string;
}) {
  const theme = useResolvedTheme(style.theme);
  const preset = PRESETS[theme.presetId];
  const customized = Object.keys(style.theme).some(
    (key) =>
      key !== "v" &&
      key !== "preset" &&
      key !== "hideBranding" &&
      key !== "banner" &&
      key !== "logoCrop",
  );

  function setTheme(update: (theme: ThemeSettings) => Partial<ThemeSettings>) {
    onStyle((current) => ({
      ...current,
      theme: sanitizeTheme({ ...current.theme, ...update(current.theme) }),
    }));
  }

  function choosePreset(id: PresetId) {
    onStyle((current) => ({
      ...current,
      // The logo's visible area belongs to the logo, not the theme's look.
      theme: sanitizeTheme({
        v: 1,
        preset: id,
        hideBranding: current.theme.hideBranding,
        logoCrop: current.theme.logoCrop,
      }),
    }));
  }

  const font = FONT_PAIRS[theme.font.id];

  return (
    <div className="flex flex-col">
      <FoldSection
        id="style:theme"
        title="Theme"
        summary={customized ? `${preset.name}, customized` : preset.name}
        hint="Every theme keeps text readable. Change any part of it below."
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Theme">
          {PRESET_LIST.map((item) => (
            <PresetOption
              key={item.id}
              name={item.name}
              description={item.description}
              theme={PRESET_THEMES[item.id]}
              selected={theme.presetId === item.id}
              onSelect={() => choosePreset(item.id)}
            />
          ))}
        </div>
        {customized ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-xs text-muted-foreground">{preset.name}, customized.</p>
            <button
              type="button"
              onClick={() => choosePreset(preset.id)}
              className="inline-flex min-h-8 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Reset to {preset.name}
            </button>
          </div>
        ) : null}
      </FoldSection>

      <ColorsSection theme={theme} logoSrc={logoSrc} setTheme={setTheme} />

      <FoldSection
        id="style:font"
        title="Font"
        summary={font.name}
        hint="Titles and section headers change; reading text stays IBM Plex Sans."
      >
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Font">
          {FONT_PAIR_IDS.map((id) => {
            const pair = FONT_PAIRS[id];
            const selected = theme.font.id === id;
            return (
              <label
                key={id}
                className={cn(
                  optionClass(selected),
                  TILE_FOCUS,
                  "flex min-h-16 flex-col justify-center gap-0.5 px-3 py-2",
                )}
              >
                <input
                  type="radio"
                  name="page-font"
                  checked={selected}
                  onChange={() => setTheme(() => ({ font: id }))}
                  aria-label={pair.name}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className="truncate text-xl leading-tight text-foreground"
                  style={{
                    fontFamily: pair.display,
                    fontWeight: pair.weight,
                    letterSpacing: pair.tracking,
                  }}
                >
                  {sampleTitle || "Spring catalogs"}
                </span>
                <span className="text-xs">{pair.name}</span>
              </label>
            );
          })}
        </div>
      </FoldSection>

      <FoldSection
        id="style:shape"
        title="Shape"
        summary={`${CORNER_NAMES[theme.corners]} corners · ${CARD_NAMES[theme.cards]} cards`}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceTiles
            legend="Corners"
            value={theme.corners}
            options={CORNER_OPTIONS}
            onChange={(corners) => setTheme(() => ({ corners }))}
          />
          <ChoiceTiles
            legend="Cards"
            value={theme.cards}
            options={CARD_OPTIONS}
            onChange={(cards) => setTheme(() => ({ cards }))}
          />
        </div>
      </FoldSection>

      <BackdropSection theme={theme} settings={style.theme} setTheme={setTheme} />

      <FoldSection
        id="style:header"
        title="Header"
        summary={`${theme.align === "center" ? "Centered" : "Left aligned"} · ${MEDIA_NAMES[theme.media]}`}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceTiles
            legend="Alignment"
            value={theme.align}
            options={ALIGN_OPTIONS}
            onChange={(align) => setTheme(() => ({ align }))}
          />
          <ChoiceTiles
            legend="Logo frame"
            value={theme.media}
            options={MEDIA_OPTIONS}
            onChange={(media) => setTheme(() => ({ media }))}
          />
        </div>
      </FoldSection>

      <BannerSection style={style} onStyle={onStyle} />

      {layout && onLayout ? (
        <FoldSection
          id="style:layout"
          title="Link cards"
          summary={
            pageKind === "contact" && layout === "simple"
              ? "List: one row each"
              : LAYOUT_SUMMARIES[layout]
          }
          hint={
            pageKind === "contact"
              ? "Bento shows your details as tiles. Covers for your website and links are found automatically when you save."
              : "Visitors can switch views too. Covers are found automatically, or upload your own."
          }
        >
          <ChoiceTiles
            legend="Link cards"
            hideLegend
            value={layout}
            options={pageKind === "contact" ? CONTACT_LAYOUT_OPTIONS : LAYOUT_OPTIONS}
            onChange={onLayout}
          />
        </FoldSection>
      ) : null}
    </div>
  );
}

function PresetOption({
  name,
  description,
  theme,
  selected,
  onSelect,
}: {
  name: string;
  description: string;
  theme: ResolvedTheme;
  selected: boolean;
  onSelect: () => void;
}) {
  const descriptionId = useId();
  return (
    <label className={cn(optionClass(selected), TILE_FOCUS, "flex flex-col gap-2 p-2")}>
      <input
        type="radio"
        name="page-theme"
        checked={selected}
        onChange={onSelect}
        aria-label={name}
        aria-describedby={descriptionId}
        className="sr-only"
      />
      {/* A tiny page in the preset: title, a card, and the accent. */}
      <span aria-hidden>
        <ThemeScope
          theme={theme}
          className="flex h-20 flex-col justify-between overflow-hidden rounded-sm p-2.5"
        >
          <span className="font-display text-2xl leading-none tracking-display text-foreground">
            Aa
          </span>
          <span className="flex h-5 items-center justify-between rounded-sm bg-card px-1.5 shadow-border">
            <span className="h-1 w-8 rounded-full bg-foreground/60" />
            <span className="size-2.5 rounded-full bg-primary" />
          </span>
        </ThemeScope>
      </span>
      <span className="flex flex-col px-0.5">
        <span className="text-sm font-medium">{name}</span>
        <span id={descriptionId} className="text-xs leading-snug">
          {description}
        </span>
      </span>
    </label>
  );
}

function ColorsSection({
  theme,
  logoSrc,
  setTheme,
}: {
  theme: ResolvedTheme;
  logoSrc: string | null;
  setTheme: (update: (theme: ThemeSettings) => Partial<ThemeSettings>) => void;
}) {
  const [suggestions, setSuggestions] = useState<SuggestedPalette[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);
  const transparentCards = theme.cards === "outline" || theme.cards === "plain";

  async function suggest() {
    if (!logoSrc) return;
    setSuggesting(true);
    setSuggestError(null);
    try {
      const palettes = paletteFromPixels(await samplePixels(logoSrc));
      setSuggestions(palettes);
      if (palettes.length === 0) setSuggestError("That logo has no solid colors to work from.");
    } catch {
      setSuggestError("Could not read the logo's colors.");
    } finally {
      setSuggesting(false);
    }
  }

  return (
    <FoldSection
      id="style:colors"
      title="Colors"
      summary={
        <span className="inline-flex items-center gap-2">
          <PaletteSwatches palette={theme.palette} />
          {theme.settings.palette ? "Your colors" : "From the theme"}
          {theme.adjusted.length > 0 ? " · adjusted for readability" : ""}
        </span>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {COLOR_FIELDS.map(({ key, label }) => (
          <ThemeColorField
            key={key}
            label={
              key === "surface" && transparentCards ? "Cards (unused with this card style)" : label
            }
            value={theme.palette[key]}
            onChange={(hex) => setTheme(() => ({ palette: { ...theme.palette, [key]: hex } }))}
          />
        ))}
      </div>
      {theme.adjusted.length > 0 ? (
        <p className="text-xs text-muted-foreground" role="status">
          {`Adjusted for readability: the page shows the ${theme.adjusted
            .map((key) => ADJUSTED_NAMES[key])
            .join(
              " and ",
            )} ${theme.adjusted.length === 1 ? "color" : "colors"} a shade lighter or darker, so everyone can read it.`}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!logoSrc || suggesting}
          onClick={() => void suggest()}
          title={logoSrc ? undefined : "Add a logo first"}
        >
          <Sparkles />
          {suggesting ? "Reading colors…" : "From my logo"}
        </Button>
        {theme.settings.palette ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTheme(() => ({ palette: undefined }))}
          >
            <RotateCcw />
            Reset colors
          </Button>
        ) : null}
      </div>
      {!logoSrc ? (
        <p className="text-xs text-muted-foreground">Add a logo to get colors that match it.</p>
      ) : null}
      {suggestError ? (
        <p className="text-sm text-destructive" role="alert">
          {suggestError}
        </p>
      ) : null}
      {suggestions && suggestions.length > 0 ? (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Colors from your logo">
          {suggestions.map((suggestion) => (
            <PaletteOption
              key={suggestion.name}
              suggestion={suggestion}
              base={theme.settings}
              onSelect={() => setTheme(() => ({ palette: suggestion.palette }))}
            />
          ))}
        </div>
      ) : null}
    </FoldSection>
  );
}

function PaletteOption({
  suggestion,
  base,
  onSelect,
}: {
  suggestion: SuggestedPalette;
  base: ThemeSettings;
  onSelect: () => void;
}) {
  const theme = useMemo(
    () => resolveTheme({ ...base, palette: suggestion.palette }),
    [base, suggestion.palette],
  );
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={suggestion.name}
      className={cn(optionClass(false), "flex flex-col gap-1.5 p-2 text-left")}
    >
      <span aria-hidden>
        <ThemeScope theme={theme} className="flex h-12 items-end justify-between rounded-sm p-2">
          <span className="font-display text-lg leading-none text-foreground">Aa</span>
          <span className="size-3 rounded-full bg-primary" />
        </ThemeScope>
      </span>
      <span className="px-0.5 text-xs font-medium">{suggestion.name}</span>
    </button>
  );
}

function BackdropSection({
  theme,
  settings,
  setTheme,
}: {
  theme: ResolvedTheme;
  settings: ThemeSettings;
  setTheme: (update: (theme: ThemeSettings) => Partial<ThemeSettings>) => void;
}) {
  const options = useMemo(
    () =>
      BACKDROPS.map((backdrop) => ({ backdrop, theme: resolveTheme({ ...settings, backdrop }) })),
    [settings],
  );
  return (
    <FoldSection
      id="style:backdrop"
      title="Background"
      summary={BACKDROP_LABELS[theme.backdrop]}
      hint="Patterns are drawn from your colors and fade when text needs it."
    >
      <div
        className="grid grid-cols-4 gap-2 sm:grid-cols-7"
        role="radiogroup"
        aria-label="Background"
      >
        {options.map((option) => {
          const selected = theme.backdrop === option.backdrop;
          return (
            <label
              key={option.backdrop}
              className={cn(optionClass(selected), TILE_FOCUS, "flex flex-col gap-1 p-1.5")}
            >
              <input
                type="radio"
                name="page-backdrop"
                checked={selected}
                onChange={() => setTheme(() => ({ backdrop: option.backdrop }))}
                className="sr-only"
              />
              <span aria-hidden>
                <ThemeScope theme={option.theme} className="h-10 rounded-sm">
                  {null}
                </ThemeScope>
              </span>
              <span className="text-center text-xs">{BACKDROP_LABELS[option.backdrop]}</span>
            </label>
          );
        })}
      </div>
    </FoldSection>
  );
}

/** "Banner, medium height", for the folded Page photo section. */
function photoSummary(banner: StyleDraft["banner"], hasPhoto: boolean): string {
  if (!hasPhoto) return "No photo";
  if (banner.display === "page") {
    return `Whole page, ${banner.tint} tint${banner.blur ? ", blurred" : ""}`;
  }
  const area = banner.crop ? ", your area" : "";
  if (banner.display === "framed") return `Framed above the title${area}`;
  return `Banner, ${banner.height} height${area}`;
}

/**
 * Page widths the editor's dashed lines show: a phone, and a full-HD window,
 * the widest common one. The banner stops growing taller well before that, so
 * it's where the banner is widest for its height and shows the narrowest band.
 */
const GUIDE_PHONE = 390;
const GUIDE_DESKTOP = 1920;
/** The framed photo's shape (PageHeading's aspect-[3/1]). */
const FRAMED_RATIO = 3;

/** The frames the photo shows in: a wide screen and a phone, or the frame above the title. */
function photoFrames(banner: StyleDraft["banner"], ratio: number): CropFrame[] {
  if (banner.display === "framed") return [{ aspect: FRAMED_RATIO }];
  const aspectAt = (width: number) => width / photoHeightPx(banner.height, ratio, width);
  // The banner is full width: the photo always fills it (CroppedImage `cover`).
  return [
    { aspect: aspectAt(GUIDE_DESKTOP), cover: true },
    { aspect: aspectAt(GUIDE_PHONE), cover: true },
  ];
}

function BannerSection({
  style,
  onStyle,
}: {
  style: StyleDraft;
  onStyle: (update: (style: StyleDraft) => StyleDraft) => void;
}) {
  const preview = imagePreview(style.banner.image);
  const banner = style.banner;
  // Older banners have no stored ratio: the editor measures it, saved with the
  // next change. Kept with the image it came from, so a replaced photo never
  // inherits it.
  const [measured, setMeasured] = useState<MeasuredRatio | null>(null);
  const ratio = ratioFor(preview, banner.ratio, measured);
  // Two photos picked quickly: only the later one lands, whichever is measured first.
  const [picks] = useState(latestOnly);
  const { error, pick } = useImagePicker(BANNER_UPLOAD, (upload) => {
    void picks.run(imageRatio(upload), (uploadRatio) =>
      onStyle((current) => ({
        ...current,
        // A new photo starts with the usual look, no area chosen.
        banner: {
          ...current.banner,
          image: { id: null, upload },
          ratio: uploadRatio,
          focus: NO_BANNER.focus,
          crop: null,
        },
      })),
    );
  });
  function set(patch: Partial<StyleDraft["banner"]>) {
    onStyle((current) => ({
      ...current,
      banner: {
        ...current.banner,
        ratio: ratioFor(imagePreview(current.banner.image), current.banner.ratio, measured),
        ...patch,
      },
    }));
  }
  // Behind the whole page, a mid-tone page color needs a near-solid tint.
  const scrim = useMemo(
    () =>
      banner.display === "page"
        ? (resolveTheme({
            ...style.theme,
            banner: {
              imageId: "previewphoto00000000",
              focus: 50,
              display: "page",
              tint: banner.tint,
            },
          }).photo?.scrim ?? 0)
        : 0,
    [banner.display, banner.tint, style.theme],
  );
  const cropping = banner.display !== "page";
  return (
    <FoldSection
      id="style:photo"
      title="Page photo"
      summary={photoSummary(banner, Boolean(preview))}
      hint={DISPLAY_HINTS[banner.display]}
    >
      {preview && cropping ? (
        <CropEditor
          src={preview}
          ratio={banner.ratio}
          crop={banner.crop}
          defaultCrop={(imageRatio) =>
            coverArea(photoFrames(banner, imageRatio)[0]!.aspect, imageRatio, 50, banner.focus)
          }
          frames={ratio ? photoFrames(banner, ratio) : []}
          caption={
            banner.display === "banner"
              ? "The photo always fills the banner, and the bright area shows in full wherever the screen's shape allows. The dashed lines are what a wide screen and a phone show."
              : "The bright area always shows in full; the dashed line is the frame above the title."
          }
          onMeasure={(imageRatio) => setMeasured({ src: preview, ratio: imageRatio })}
          onChange={(crop, imageRatio) => set({ crop, ratio: imageRatio })}
        />
      ) : preview ? (
        <div className="logo-well relative overflow-hidden p-0">
          <img src={preview} alt="" className="mx-auto block max-h-72 w-full object-contain" />
        </div>
      ) : (
        <ImageInput onFile={(file) => void pick(file)} label="Page photo" className="block">
          {({ dragging }) => (
            <span
              className={cn(
                "logo-well pressable relative overflow-hidden p-0",
                dragging ? "border-foreground bg-card" : null,
              )}
            >
              <span className="flex min-h-[4.75rem] w-full items-center gap-3 px-4 py-3">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-well text-muted-foreground">
                  <ImagePlus className="size-5" aria-hidden />
                </span>
                <span className="text-sm text-muted-foreground">
                  Drop a photo, or click to upload
                  <span className="mt-0.5 block text-xs">Wide photos work best</span>
                </span>
              </span>
            </span>
          )}
        </ImageInput>
      )}
      {preview ? (
        <>
          <ChoiceTiles
            legend="Show it"
            value={banner.display}
            options={DISPLAY_OPTIONS}
            onChange={(display) => set({ display })}
          />
          {banner.display === "banner" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <ChoiceTiles
                legend="Height"
                value={banner.height}
                options={HEIGHT_OPTIONS}
                onChange={(height) => set({ height })}
              />
              <ChoiceTiles
                legend="Fade into the page"
                value={banner.fade}
                options={FADE_OPTIONS}
                onChange={(fade) => set({ fade })}
              />
            </div>
          ) : null}
          {banner.display === "page" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <ChoiceTiles
                legend="Tint"
                value={banner.tint}
                options={TINT_OPTIONS}
                onChange={(tint) => set({ tint })}
              />
              <ChoiceTiles
                legend="Blur"
                value={banner.blur ? "soft" : "off"}
                options={BLUR_OPTIONS}
                onChange={(blur) => set({ blur: blur === "soft" })}
              />
            </div>
          ) : null}
          {banner.display === "page" && scrim >= SCRIM_HIDES_PHOTO ? (
            <p className="text-xs text-muted-foreground" role="status">
              With this page color the photo is mostly covered, so text stays readable. A lighter or
              darker background color shows more of it.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
            <ImageInput onFile={(file) => void pick(file)} label="Replace photo">
              {() => (
                <span className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground">
                  <ImagePlus className="size-4" aria-hidden />
                  Replace photo
                </span>
              )}
            </ImageInput>
            <button
              type="button"
              onClick={() => {
                picks.cancel();
                onStyle((current) => ({ ...current, banner: NO_BANNER }));
              }}
              className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
              Remove photo
            </button>
          </div>
        </>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </FoldSection>
  );
}

/** A photo's width over its height, or null when it can't be read. */
async function imageRatio(src: string): Promise<number | null> {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    return measureRatio(image.naturalWidth, image.naturalHeight);
  } catch {
    return null;
  }
}
