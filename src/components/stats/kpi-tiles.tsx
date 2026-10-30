import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { formatCount, percentChange } from "@/lib/analytics";
import type { PeriodTotals } from "@/lib/analytics.functions";
import { cn } from "@/lib/utils";

function rate(totals: PeriodTotals): number | null {
  return totals.uniques > 0 ? Math.round((totals.clickers / totals.uniques) * 100) : null;
}

function Delta({
  current,
  previous,
  days,
  points = false,
  comparable,
}: {
  current: number;
  previous: number;
  days: number;
  /** Rates change in percentage points, not percent of a percent. */
  points?: boolean;
  /** False when the previous period wasn't (fully) counted. */
  comparable: boolean;
}) {
  if (!comparable) {
    return <span className="text-xs text-muted-foreground">No earlier data</span>;
  }
  const change = points
    ? previous > 0
      ? current - previous
      : null
    : percentChange(current, previous);
  const period = `vs previous ${days} days`;
  if (change === null) {
    return (
      <span className="text-xs text-muted-foreground">
        {current > 0 ? "New this period" : "No change"}
      </span>
    );
  }
  if (change === 0) return <span className="text-xs text-muted-foreground">Same as before</span>;
  const up = change > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs",
        up ? "text-foreground" : "text-destructive",
      )}
      title={period}
    >
      <Icon className="size-3.5" aria-hidden />
      <span>
        {up ? "+" : "−"}
        {Math.abs(change)}
        {points ? " pts" : "%"}
      </span>
      <span className="sr-only">{period}</span>
    </span>
  );
}

/** The headline numbers, each against the period before it. */
export function KpiTiles({
  current,
  previous,
  days,
  comparable,
  clickNoun,
  "data-tour": tour,
}: {
  current: PeriodTotals;
  previous: PeriodTotals;
  days: number;
  comparable: boolean;
  clickNoun: string;
  /** A walkthrough target (see tours/chapters). */
  "data-tour"?: string;
}) {
  const ctr = rate(current);
  const tiles = [
    {
      label: "Views",
      value: formatCount(current.views),
      now: current.views,
      before: previous.views,
      points: false,
    },
    {
      label: "Visitors",
      value: formatCount(current.uniques),
      now: current.uniques,
      before: previous.uniques,
      points: false,
    },
    {
      label: clickNoun.charAt(0).toUpperCase() + clickNoun.slice(1),
      value: formatCount(current.clicks),
      now: current.clicks,
      before: previous.clicks,
      points: false,
    },
    {
      label: "Click-through",
      value: ctr === null ? "—" : `${ctr}%`,
      now: ctr ?? 0,
      before: rate(previous) ?? 0,
      points: true,
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 @min-[30rem]:grid-cols-4" data-tour={tour}>
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="flex min-w-0 flex-col gap-1 rounded-2xl bg-card p-4 shadow-border"
        >
          <dt className="truncate text-sm text-muted-foreground">{tile.label}</dt>
          <dd className="flex flex-col gap-0.5">
            <span className="text-2xl font-medium text-foreground">{tile.value}</span>
            <Delta current={tile.now} previous={tile.before} days={days} points={tile.points}
              comparable={comparable}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** How visits arrived: scanned from a QR code or opened from a link. */
export function SplitBar({ qr, link }: { qr: number; link: number }) {
  const total = qr + link;
  const qrShare = total > 0 ? Math.round((qr / total) * 100) : 0;
  const linkShare = total > 0 ? 100 - qrShare : 0;
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:p-5">
      <h3 className="text-base font-medium text-foreground">How people arrive</h3>
      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-well" aria-hidden>
        {qr > 0 ? <span className="h-full bg-chart-qr" style={{ flexGrow: qr }} /> : null}
        {link > 0 ? <span className="h-full bg-chart-link" style={{ flexGrow: link }} /> : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="flex items-start gap-2">
          <span className="mt-1.5 size-2.5 shrink-0 rounded-[3px] bg-chart-qr" aria-hidden />
          <div>
            <dt className="text-muted-foreground">QR scans</dt>
            <dd className="font-medium text-foreground">
              {formatCount(qr)} <span className="font-normal text-muted-foreground">· {qrShare}%</span>
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-2">
          <span className="mt-1.5 size-2.5 shrink-0 rounded-[3px] bg-chart-link" aria-hidden />
          <div>
            <dt className="text-muted-foreground">Link visits</dt>
            <dd className="font-medium text-foreground">
              {formatCount(link)}{" "}
              <span className="font-normal text-muted-foreground">· {linkShare}%</span>
            </dd>
          </div>
        </div>
      </dl>
    </section>
  );
}
