import type { CSSProperties, ReactNode } from "react";
import { PageThemeContext } from "@/components/page-theme-context";
import type { ResolvedTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/**
 * Renders a public page (and the studio's preview of it) in its theme: the
 * theme's tokens become custom properties on one wrapper, so every token
 * utility inside picks them up, and components that vary by theme (header
 * alignment, logo style, the footer) read it from context.
 *
 * Every value in `theme.vars` comes from resolveTheme, built only from
 * validated hex colors and fixed words, so nothing a creator typed reaches
 * CSS as free text.
 */
export function ThemeScope({
  theme,
  document = false,
  className,
  style: extra,
  children,
}: {
  theme: ResolvedTheme;
  /** Also color the page behind it (overscroll, the mobile browser bar). */
  document?: boolean;
  className?: string;
  /** Extra custom properties (the studio preview's viewport size). */
  style?: Record<string, string>;
  children: ReactNode;
}) {
  const style = { ...theme.vars, ...extra, colorScheme: theme.scheme } as CSSProperties;
  return (
    <PageThemeContext.Provider value={theme}>
      {document ? (
        <style>{`html,body{background-color:${theme.colors.background};color-scheme:${theme.scheme}}`}</style>
      ) : null}
      <div
        className={cn("page-theme", className)}
        data-theme={theme.presetId}
        data-cards={theme.cards}
        data-backdrop={theme.backdrop}
        style={style}
      >
        {children}
      </div>
    </PageThemeContext.Provider>
  );
}
