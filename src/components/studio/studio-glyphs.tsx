import type { ReactNode } from "react";

/**
 * Small drawings for studio choices that no stock icon can tell apart:
 * corner radii, card styles, where a photo sits. Drawn like lucide (24×24,
 * 1.5 stroke, currentColor) so they sit with the lucide icons around them.
 * Always decorative: the tile's label names the option.
 */
function Glyph({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** A phone-shaped page outline, for photo glyphs. */
const PAGE = { x: 6, y: 2.75, width: 12, height: 18.5, rx: 2 };

export function CornersGlyph({ radius }: { radius: "sharp" | "soft" | "round" }) {
  const rx = radius === "sharp" ? 0 : radius === "soft" ? 3 : 8;
  return (
    <Glyph>
      <rect x={4} y={4} width={16} height={16} rx={rx} />
    </Glyph>
  );
}

export function CardGlyph({ style }: { style: "filled" | "outline" | "raised" | "plain" }) {
  return (
    <Glyph>
      {style === "raised" ? (
        <rect x={4.5} y={8.5} width={17} height={9} rx={2} strokeOpacity={0.35} fill="currentColor" fillOpacity={0.12} />
      ) : null}
      {style === "plain" ? (
        <path d="M3 17.5h18" />
      ) : (
        <rect
          x={2.75}
          y={6.75}
          width={17}
          height={9}
          rx={2}
          stroke={style === "filled" ? "none" : "currentColor"}
          fill={style === "outline" ? "none" : "currentColor"}
          fillOpacity={style === "outline" ? undefined : 0.28}
        />
      )}
      <path d={style === "plain" ? "M5 12.5h9" : "M6 11.25h8"} />
    </Glyph>
  );
}

export function LogoFrameGlyph({ frame }: { frame: "card" | "circle" | "plain" }) {
  return (
    <Glyph>
      {frame === "card" ? <rect x={4} y={4} width={16} height={16} rx={3.5} /> : null}
      {frame === "circle" ? <circle cx={12} cy={12} r={8.25} /> : null}
      <path d="M12 8.5l3.5 3.5-3.5 3.5-3.5-3.5z" fill="currentColor" fillOpacity={0.35} />
    </Glyph>
  );
}

export function PhotoDisplayGlyph({ display }: { display: "banner" | "page" | "framed" }) {
  return (
    <Glyph>
      {display === "banner" ? (
        <path d="M6 9V4.75a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2V9z" fill="currentColor" fillOpacity={0.3} stroke="none" />
      ) : null}
      {display === "page" ? <rect {...PAGE} fill="currentColor" fillOpacity={0.3} stroke="none" /> : null}
      {display === "framed" ? (
        <rect x={8} y={5} width={8} height={4} rx={1} fill="currentColor" fillOpacity={0.3} />
      ) : null}
      <rect {...PAGE} />
      <path d="M9 13h6M9 16h4" />
    </Glyph>
  );
}

export function BannerHeightGlyph({ height }: { height: "short" | "medium" | "tall" }) {
  const bottom = height === "short" ? 7 : height === "medium" ? 10 : 13.5;
  return (
    <Glyph>
      <path
        d={`M6 ${bottom}V4.75a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2V${bottom}z`}
        fill="currentColor"
        fillOpacity={0.3}
        stroke="none"
      />
      <rect {...PAGE} />
    </Glyph>
  );
}

/** A band that fades out downward: in four soft steps, or two crisp ones. */
export function FadeGlyph({ fade }: { fade: "soft" | "crisp" }) {
  const steps = fade === "soft" ? [0.45, 0.32, 0.2, 0.09] : [0.45, 0.45, 0.45, 0.12];
  return (
    <Glyph>
      {steps.map((opacity, index) => (
        <rect
          key={index}
          x={3}
          y={4 + index * 4}
          width={18}
          height={4}
          fill="currentColor"
          fillOpacity={opacity}
          stroke="none"
        />
      ))}
      <rect x={3} y={4} width={18} height={16} rx={2} />
    </Glyph>
  );
}

/** A photo (a hill and a sun) under a light or a heavy veil of the page color. */
export function TintGlyph({ tint }: { tint: "light" | "strong" }) {
  const photo = tint === "light" ? 1 : 0.4;
  return (
    <Glyph>
      <rect x={3} y={4} width={18} height={16} rx={2} fill="currentColor" fillOpacity={tint === "light" ? 0.1 : 0.32} />
      <path d="M3.75 17l5-5.5 4 4 2.5-2.5 5 4" strokeOpacity={photo} />
      <circle cx={15.5} cy={8.5} r={1.5} strokeOpacity={photo} />
    </Glyph>
  );
}

/** A sharp dot, or one with a soft halo. */
export function BlurGlyph({ blur }: { blur: "off" | "soft" }) {
  return (
    <Glyph>
      {blur === "soft" ? (
        <>
          <circle cx={12} cy={12} r={8.5} strokeOpacity={0.18} />
          <circle cx={12} cy={12} r={6.75} strokeOpacity={0.4} />
          <circle cx={12} cy={12} r={5} fill="currentColor" fillOpacity={0.2} strokeOpacity={0.7} />
        </>
      ) : (
        <circle cx={12} cy={12} r={6} fill="currentColor" fillOpacity={0.3} />
      )}
    </Glyph>
  );
}
