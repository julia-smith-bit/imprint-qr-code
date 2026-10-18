import { useId, useMemo, useState, type ReactNode } from "react";
import { ImagePlus, LayoutGrid, RotateCcw, Rows3, Sparkles, X } from "lucide-react";
import { ThemeScope } from "@/components/page-theme";
import { useResolvedTheme } from "@/components/page-theme-context";
import { Segmented } from "@/components/stats/segmented";
import { ThemeColorField } from "@/components/studio/color-field";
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

const CORNER_OPTIONS: readonly { value: Corners; label: string }[] = [
  { value: "sharp", label: "Sharp" },
  { value: "soft", label: "Soft" },
  { value: "round", label: "Round" },
];

const CARD_OPTIONS: readonly { value: CardStyle; label: string }[] = [
  { value: "filled", label: "Filled" },
  { value: "outline", label: "Outline" },
  { value: "raised", label: "Raised" },
  { value: "plain", label: "Plain" },
];

const ALIGN_OPTIONS: readonly { value: HeaderAlign; label: string }[] = [
  { value: "center", label: "Center" },
  { value: "left", label: "Left" },
];

const MEDIA_OPTIONS: readonly { value: HeaderMedia; label: string }[] = [
  { value: "card", label: "Card" },
  { value: "circle", label: "Circle" },
  { value: "plain", label: "No frame" },
];

const DISPLAY_OPTIONS: readonly { value: BannerDisplay; label: string }[] = [
  { value: "banner", label: "Banner" },
  { value: "page", label: "Whole page" },
  { value: "framed", label: "Framed" },
];

const DISPLAY_HINTS: Record<BannerDisplay, string> = {
  banner: "Optional. Full width across the top, fading into the page below.",
  page: "Optional. Fills the page behind everything, under a tint that keeps text readable.",
  framed: "Optional. A rounded photo above the title, inside the page column.",
};

const HEIGHT_OPTIONS: readonly { value: BannerHeight; label: string }[] = [
  { value: "short", label: "Short" },
  { value: "medium", label: "Medium" },
  { value: "tall", label: "Tall" },
];

const FADE_OPTIONS: readonly { value: BannerFade; label: string }[] = [
  { value: "soft", label: "Soft" },
  { value: "crisp", label: "Crisp" },
];

const TINT_OPTIONS: readonly { value: BannerTint; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "strong", label: "Strong" },
];

const BLUR_OPTIONS: readonly { value: "off" | "soft"; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "soft", label: "Soft" },
];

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

/** The studio's selected / unselected option look (Payload, Link cards…). */
function optionClass(selected: boolean): string {
  return cn(
    "pressable cursor-pointer rounded-md border duration-quick ease-out",
    selected
      ? "border-foreground bg-card text-foreground"
      : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  const legendId = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-labelledby={legendId}>
      <legend id={legendId} className="pb-1 text-sm font-medium text-foreground">
        {title}
      </legend>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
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
  logoSrc,
  sampleTitle,
}: {
  style: StyleDraft;
  onStyle: (update: (style: StyleDraft) => StyleDraft) => void;
  /** Link Hubs only: the default link view. */
  layout?: PageLayout;
  onLayout?: (layout: PageLayout) => void;
  /** The page's logo, for "From my logo". */
  logoSrc: string | null;
  /** The page title, shown in each font. */
  sampleTitle: string;
}) {
  const theme = useResolvedTheme(style.theme);
  const preset = PRESETS[theme.presetId];
  const customized = Object.keys(style.theme).some(
    (key) => key !== "v" && key !== "preset" && key !== "hideBranding" && key !== "banner",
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
      theme: sanitizeTheme({ v: 1, preset: id, hideBranding: current.theme.hideBranding }),
    }));
  }

  return (
    <div className="flex flex-col gap-6">
      <Section title="Theme" hint="Every theme keeps text readable. Change any part of it below.">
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
      </Section>

      <ColorsSection theme={theme} logoSrc={logoSrc} setTheme={setTheme} />

      <Section
        title="Font"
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
      </Section>

      <Section title="Shape">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">Corners</p>
            <Segmented
              label="Corners"
              value={theme.corners}
              options={CORNER_OPTIONS}
              onChange={(corners) => setTheme(() => ({ corners }))}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">Cards</p>
            <Segmented
              label="Cards"
              value={theme.cards}
              options={CARD_OPTIONS}
              onChange={(cards) => setTheme(() => ({ cards }))}
              className="w-full"
            />
          </div>
        </div>
      </Section>

      <BackdropSection theme={theme} settings={style.theme} setTheme={setTheme} />

      <Section title="Header">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">Alignment</p>
            <Segmented
              label="Header alignment"
              value={theme.align}
              options={ALIGN_OPTIONS}
              onChange={(align) => setTheme(() => ({ align }))}
              className="w-full"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">Logo frame</p>
            <Segmented
              label="Logo frame"
              value={theme.media}
              options={MEDIA_OPTIONS}
              onChange={(media) => setTheme(() => ({ media }))}
              className="w-full"
            />
          </div>
        </div>
      </Section>

      <BannerSection style={style} onStyle={onStyle} />

      {layout && onLayout ? <LinkViewSection layout={layout} onLayout={onLayout} /> : null}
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
    <label className={cn(optionClass(selected), "flex flex-col gap-2 p-2")}>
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
    <Section title="Colors">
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
    </Section>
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
    <Section
      title="Background"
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
              className={cn(optionClass(selected), "flex flex-col gap-1 p-1.5")}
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
    </Section>
  );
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
  // Older banners have no stored ratio: it is measured here, and saved with the next change.
  const [measured, setMeasured] = useState<number | null>(null);
  const ratio = banner.ratio ?? measured;
  const phoneShowsAll =
    ratio !== null &&
    visibleShare(photoHeightPx(banner.height, ratio, GUIDE_PHONE), GUIDE_PHONE, ratio) >= 0.999;
  const { error, pick } = useImagePicker(BANNER_UPLOAD, (upload) => {
    void imageRatio(upload).then((uploadRatio) =>
      onStyle((current) => ({
        ...current,
        banner: { ...current.banner, image: { id: null, upload }, ratio: uploadRatio },
      })),
    );
  });
  function set(patch: Partial<StyleDraft["banner"]>) {
    onStyle((current) => ({
      ...current,
      banner: { ...current.banner, ratio: current.banner.ratio ?? measured, ...patch },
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
  return (
    <Section title="Page photo" hint={DISPLAY_HINTS[banner.display]}>
      <ImageInput onFile={(file) => void pick(file)} label="Page photo" className="block">
        {({ dragging }) => (
          <span
            className={cn(
              "logo-well pressable relative overflow-hidden p-0",
              dragging ? "border-foreground bg-card" : null,
            )}
          >
            {preview ? (
              <PhotoCropGuide
                src={preview}
                ratio={ratio}
                banner={banner}
                onRatio={(value) => setMeasured(value)}
              />
            ) : (
              <span className="flex min-h-[4.75rem] w-full items-center gap-3 px-4 py-3">
                <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-well text-muted-foreground">
                  <ImagePlus className="size-5" aria-hidden />
                </span>
                <span className="text-sm text-muted-foreground">
                  Drop a photo, or click to upload
                  <span className="mt-0.5 block text-xs">Wide photos work best</span>
                </span>
              </span>
            )}
          </span>
        )}
      </ImageInput>
      {preview && banner.display !== "page" ? (
        <p className="-mt-1 text-xs text-muted-foreground">
          {banner.display === "banner"
            ? phoneShowsAll
              ? "The bright area is what a wide screen shows; a phone shows the whole photo."
              : "The bright area is what a wide screen shows; the dashed line, a phone."
            : "The bright area is what the frame shows."}
        </p>
      ) : null}
      {preview ? (
        <>
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">Show it</p>
            <Segmented
              label="Show the photo"
              value={banner.display}
              options={DISPLAY_OPTIONS}
              onChange={(display) => set({ display })}
              className="w-full"
            />
          </div>
          {banner.display !== "page" ? (
            <FocusSlider value={banner.focus} onChange={(focus) => set({ focus })} />
          ) : null}
          {banner.display !== "framed" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {banner.display === "banner" ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-muted-foreground">Height</p>
                    <Segmented
                      label="Banner height"
                      value={banner.height}
                      options={HEIGHT_OPTIONS}
                      onChange={(height) => set({ height })}
                      className="w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-muted-foreground">Fade into the page</p>
                    <Segmented
                      label="Banner fade"
                      value={banner.fade}
                      options={FADE_OPTIONS}
                      onChange={(fade) => set({ fade })}
                      className="w-full"
                    />
                  </div>
                </>
              ) : null}
              {banner.display === "page" ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-muted-foreground">Tint</p>
                    <Segmented
                      label="Photo tint"
                      value={banner.tint}
                      options={TINT_OPTIONS}
                      onChange={(tint) => set({ tint })}
                      className="w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs text-muted-foreground">Blur</p>
                    <Segmented
                      label="Photo blur"
                      value={banner.blur ? "soft" : "off"}
                      options={BLUR_OPTIONS}
                      onChange={(blur) => set({ blur: blur === "soft" })}
                      className="w-full"
                    />
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          {banner.display === "page" && scrim >= SCRIM_HIDES_PHOTO ? (
            <p className="text-xs text-muted-foreground" role="status">
              With this page color the photo is mostly covered, so text stays readable. A lighter or
              darker background color shows more of it.
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => onStyle((current) => ({ ...current, banner: NO_BANNER }))}
            className="pressable inline-flex h-9 items-center gap-1 self-start rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
            Remove photo
          </button>
        </>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </Section>
  );
}

/** Page widths the crop guide shows: a phone, and a wide desktop window. */
const GUIDE_PHONE = 390;
const GUIDE_DESKTOP = 1440;
/** The framed photo's shape (PageHeading's aspect-[3/1]). */
const FRAMED_RATIO = 3;

/** How much of the photo's height a frame this tall shows at this width (0–1). */
function visibleShare(frameHeight: number, width: number, ratio: number): number {
  return Math.min(1, frameHeight / (width / ratio));
}

/**
 * The whole photo, with the band each screen keeps: the bright area for a
 * wide screen (or the frame), a dashed line for a phone. It follows the
 * position slider, so creators see the crop instead of guessing it.
 */
function PhotoCropGuide({
  src,
  ratio,
  banner,
  onRatio,
}: {
  src: string;
  ratio: number | null;
  banner: StyleDraft["banner"];
  onRatio: (ratio: number) => void;
}) {
  const shown = ratio ?? FRAMED_RATIO;
  // Tall photos are narrowed so the guide stays a sensible height.
  const width = `${(shown / Math.max(shown, 2)) * 100}%`;
  let main: number | null = null;
  let phone: number | null = null;
  if (banner.display === "banner") {
    main = visibleShare(photoHeightPx(banner.height, ratio, GUIDE_DESKTOP), GUIDE_DESKTOP, shown);
    phone = visibleShare(photoHeightPx(banner.height, ratio, GUIDE_PHONE), GUIDE_PHONE, shown);
  } else if (banner.display === "framed") {
    main = Math.min(1, shown / FRAMED_RATIO);
  }
  const band = (share: number) => ({
    top: `${(1 - share) * banner.focus}%`,
    height: `${share * 100}%`,
  });
  return (
    <span
      className="relative mx-auto block overflow-hidden"
      style={{ width, aspectRatio: String(shown) }}
    >
      <img
        src={src}
        alt=""
        className="block size-full object-cover"
        onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (naturalWidth > 0 && naturalHeight > 0)
            onRatio(roundRatio(naturalWidth / naturalHeight));
        }}
      />
      {main !== null && main < 0.999 ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 rounded-[2px] shadow-[0_0_0_9999px_rgb(0_0_0/0.45)] outline outline-2 outline-white"
          style={band(main)}
        />
      ) : null}
      {phone !== null && phone < 0.999 ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-1 border-2 border-dashed border-white/90"
          style={band(phone)}
        />
      ) : null}
    </span>
  );
}

/** Which band of the photo stays in view: top to bottom, as a percentage. */
function FocusSlider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        Position
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="Photo position"
        aria-valuetext={focusLabel(value)}
        className="h-9 w-full cursor-pointer accent-foreground"
      />
      <div className="flex justify-between text-xs text-muted-foreground" aria-hidden>
        <span>Top</span>
        <span>Center</span>
        <span>Bottom</span>
      </div>
    </div>
  );
}

function focusLabel(value: number): string {
  if (value <= 5) return "Top";
  if (value >= 95) return "Bottom";
  if (value >= 45 && value <= 55) return "Center";
  return `${value}% from the top`;
}

function roundRatio(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** A photo's width over its height, or null when it can't be read. */
async function imageRatio(src: string): Promise<number | null> {
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image.naturalHeight > 0 ? roundRatio(image.naturalWidth / image.naturalHeight) : null;
  } catch {
    return null;
  }
}

function LinkViewSection({
  layout,
  onLayout,
}: {
  layout: PageLayout;
  onLayout: (layout: PageLayout) => void;
}) {
  return (
    <Section
      title="Link cards"
      hint="Visitors can switch views too. Covers are found automatically, or upload your own."
    >
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Link cards">
        {(
          [
            { value: "simple", label: "Simple", hint: "Label and address", Icon: Rows3 },
            { value: "visual", label: "Visual", hint: "Cover image cards", Icon: LayoutGrid },
          ] as const
        ).map(({ value, label, hint, Icon }) => {
          const selected = layout === value;
          return (
            <label
              key={value}
              className={cn(optionClass(selected), "flex min-h-14 items-center gap-3 px-3 py-2")}
            >
              <input
                type="radio"
                name="link-layout"
                value={value}
                checked={selected}
                onChange={() => onLayout(value)}
                className="sr-only"
              />
              <Icon className="size-4 shrink-0" aria-hidden />
              <span className="flex flex-col">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs">{hint}</span>
              </span>
            </label>
          );
        })}
      </div>
    </Section>
  );
}
