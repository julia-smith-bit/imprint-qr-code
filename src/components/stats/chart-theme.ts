import { useEffect, useState } from "react";

/**
 * One place for how Identicuz charts look, so every recharts chart reads as
 * part of the same app. Colours are the `@theme` tokens in styles.css (SVG
 * presentation attributes resolve `var()`), so a palette change there
 * restyles every chart.
 *
 * Series colours were checked with the dataviz palette validator against
 * the card surface (CVD-safe, >= 3:1). Add a series here, then re-run it.
 */
export const SERIES = {
  qr: { label: "QR scans", color: "var(--color-chart-qr)" },
  link: { label: "Link visits", color: "var(--color-chart-link)" },
} as const;

export const CHART = {
  grid: "var(--color-border)",
  axis: "var(--color-border)",
  tick: { fill: "var(--color-muted-foreground)", fontSize: 12 },
  /** Hover band behind the active category. */
  cursor: { fill: "var(--color-well)", fillOpacity: 0.7 },
  /** Days the data doesn't cover (before tracking began). */
  untracked: "var(--color-well)",
  /** Bars never fill their slot (dataviz: <= 24px, the rest is air). */
  maxBarSize: 24,
  /** Rounded data end, square at the baseline. */
  radius: 4,
  /** Surface gap between stacked segments. */
  gap: 2,
} as const;

/** Chart animation follows the OS "reduce motion" setting. */
export function useChartAnimation(): boolean {
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAnimate(!media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return animate;
}

/** A clean axis top: small counts step by 2, larger ones by 1/2/2.5/5 × 10ⁿ. */
export function niceTop(value: number): number {
  if (value <= 2) return 2;
  if (value <= 10) return Math.ceil(value / 2) * 2;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * magnitude >= value) return step * magnitude;
  }
  return value;
}
