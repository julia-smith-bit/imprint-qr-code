import { cn } from "@/lib/utils";

/**
 * A week of views as a tiny line, drawn in currentColor. Decorative: the
 * number beside it carries the value.
 */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const width = 56;
  const height = 20;
  const pad = 2;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => {
    const x = pad + index * step;
    const y = height - pad - (value / max) * (height - pad * 2);
    return [x, y] as const;
  });
  const last = points[points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={cn("h-5 w-14 shrink-0 overflow-visible", className)}
      aria-hidden
    >
      <polyline
        points={points.map(([x, y]) => `${x},${y}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {last ? <circle cx={last[0]} cy={last[1]} r={2} fill="currentColor" /> : null}
    </svg>
  );
}
