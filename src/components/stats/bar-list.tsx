import { useState, type ReactNode } from "react";
import { formatCount } from "@/lib/analytics";

export type BarRow = {
  key: string;
  name: ReactNode;
  /** Secondary line under the name (a host, "Removed from the page"…). */
  detail?: ReactNode;
  value: number;
  icon?: ReactNode;
};

/**
 * Ranked rows with a thin bar each: one series, one colour (ink). The value
 * sits at the end of the row in text colour, never in the bar colour.
 */
export function BarList({
  title,
  rows,
  limit = 5,
  empty = "Nothing yet.",
  unit,
}: {
  title: string;
  rows: BarRow[];
  limit?: number;
  empty?: string;
  /** Screen-reader unit for the values, e.g. "views". */
  unit: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const max = Math.max(1, ...rows.map((row) => row.value));
  const visible = showAll ? rows : rows.slice(0, limit);
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:p-5">
      <h3 className="text-base font-medium text-foreground">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((row) => (
            <li key={row.key} className="flex flex-col gap-1.5">
              <div className="flex items-start gap-3">
                {row.icon ? (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
                    {row.icon}
                  </span>
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{row.name}</p>
                  {row.detail ? (
                    <p className="truncate text-xs text-muted-foreground">{row.detail}</p>
                  ) : null}
                </div>
                <p className="shrink-0 text-sm font-medium tabular-nums text-foreground">
                  {formatCount(row.value)}
                  <span className="sr-only"> {unit}</span>
                </p>
              </div>
              <div className="h-1.5 w-full rounded-full bg-well" aria-hidden>
                <div
                  className="h-full rounded-full bg-foreground/80"
                  style={{ width: `${Math.max(row.value > 0 ? 2 : 0, (row.value / max) * 100)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {rows.length > limit ? (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="min-h-9 self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {showAll ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      ) : null}
    </section>
  );
}
