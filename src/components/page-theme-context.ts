import { createContext, useContext, useMemo } from "react";
import type { ImageCrop } from "@/lib/crop";
import { imageSrc } from "@/lib/images";
import {
  DEFAULT_THEME,
  resolveTheme,
  type BannerFocus,
  type ResolvedTheme,
  type ThemeSettings,
} from "@/lib/theme";

/**
 * A framed photo of a stored page, as PageHeading shows it (a banner or
 * whole-page photo is drawn by the page shell instead).
 */
export function pageBanner(theme: ResolvedTheme): {
  src: string;
  focus: BannerFocus;
  crop: ImageCrop | null;
  ratio: number | null;
} | null {
  const photo = theme.photo;
  return photo?.display === "framed"
    ? { src: imageSrc(photo.imageId), focus: photo.focus, crop: photo.crop, ratio: photo.ratio }
    : null;
}

/** Paper, Identicuz's own look: the theme of every page that hasn't chosen one. */
export const DEFAULT_RESOLVED = resolveTheme(DEFAULT_THEME);

/** The theme of the public page being rendered; Paper outside any ThemeScope. */
export const PageThemeContext = createContext<ResolvedTheme>(DEFAULT_RESOLVED);

export function usePageTheme(): ResolvedTheme {
  return useContext(PageThemeContext);
}

/** Resolve stored settings once per distinct value (the studio re-renders a lot). */
export function useResolvedTheme(settings: ThemeSettings | null | undefined): ResolvedTheme {
  const key = settings ? JSON.stringify(settings) : "";
  return useMemo(
    () => (key ? resolveTheme(JSON.parse(key) as ThemeSettings) : DEFAULT_RESOLVED),
    [key],
  );
}
