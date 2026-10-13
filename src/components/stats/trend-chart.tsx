import { useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceArea,
  Rectangle,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
  type TooltipContentProps,
} from "recharts";
import { formatCount } from "@/lib/analytics";
import type { DayPoint } from "@/lib/analytics.functions";
import { CHART, SERIES, niceTop, useChartAnimation } from "@/components/stats/chart-theme";

function dayLabel(day: string, pattern = "EEE, MMM d"): string {
  return format(parseISO(day), pattern);
}

function summary(points: DayPoint[]) {
  return points.reduce(
    (sum, point) => ({
      qr: sum.qr + point.qr,
      link: sum.link + point.link,
      clicks: sum.clicks + point.clicks,
    }),
    { qr: 0, link: 0, clicks: 0 },
  );
}

/**
 * Stacked segments: a rounded data end only on the top non-empty segment,
 * and a surface gap where QR meets link (dataviz mark spec).
 */
function segmentShape(segment: "qr" | "link") {
  function SegmentShape(props: BarShapeProps) {
    const point = props.payload as DayPoint | undefined;
    if (!point || props.height <= 0) return <g />;
    const onTop = segment === "link" || point.link === 0;
    const gap = segment === "qr" && point.link > 0 ? Math.min(CHART.gap, props.height / 2) : 0;
    return (
      <Rectangle
        x={props.x}
        y={props.y + gap}
        width={props.width}
        height={props.height - gap}
        fill={props.fill}
        radius={onTop ? [CHART.radius, CHART.radius, 0, 0] : 0}
      />
    );
  }
  return SegmentShape;
}

/**
 * Edge ticks anchor inward (first to the left, last to the right) so the
 * labels never hang off the chart, however narrow the day columns get.
 */
function EdgeTick({
  x,
  y,
  payload,
  first,
  last,
}: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: unknown };
  first: string;
  last: string;
}) {
  const day = String(payload?.value ?? "");
  const anchor = day === first ? "start" : day === last ? "end" : "middle";
  const shift = day === first ? -4 : day === last ? 4 : 0;
  return (
    <text
      x={Number(x ?? 0) + shift}
      y={Number(y ?? 0) + 12}
      textAnchor={anchor}
      fill={CHART.tick.fill}
      fontSize={CHART.tick.fontSize}
    >
      {day === last ? "Today" : dayLabel(day, "MMM d")}
    </text>
  );
}

const qrShape = segmentShape("qr");
const linkShape = segmentShape("link");

function DayTooltip({
  active,
  payload,
  clickNoun,
}: TooltipContentProps & { clickNoun: string }) {
  const point = payload?.[0]?.payload as DayPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="min-w-40 rounded-lg bg-card px-3 py-2 text-sm shadow-border-hover">
      <p className="font-medium text-foreground">{dayLabel(point.day)}</p>
      {point.tracked ? (
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-muted-foreground">
          <dt className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-[2px]" style={{ background: SERIES.qr.color }} />
            QR
          </dt>
          <dd className="text-right tabular-nums text-foreground">{formatCount(point.qr)}</dd>
          <dt className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-[2px]" style={{ background: SERIES.link.color }} />
            Link
          </dt>
          <dd className="text-right tabular-nums text-foreground">{formatCount(point.link)}</dd>
          <dt className="capitalize">{clickNoun}</dt>
          <dd className="text-right tabular-nums text-foreground">{formatCount(point.clicks)}</dd>
        </dl>
      ) : (
        <p className="mt-0.5 text-muted-foreground">Not tracked yet</p>
      )}
    </div>
  );
}

/**
 * Views per day, QR scans stacked under link visits, on one axis. Days
 * before tracking began sit in a muted band instead of reading as zeros.
 * Hover, tap or arrow keys show a day; a table view carries every value.
 */
export function TrendChart({
  series,
  clickNoun,
  trackedDay,
}: {
  series: DayPoint[];
  /** "clicks" on a Link Hub, "taps" on a contact page. */
  clickNoun: string;
  /** First counted day (`YYYY-MM-DD`, viewer's time zone). */
  trackedDay: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const animate = useChartAnimation();
  const top = niceTop(Math.max(0, ...series.map((point) => point.qr + point.link)));
  const totals = summary(series);
  const totalViews = totals.qr + totals.link;
  const untracked = series.filter((point) => !point.tracked);
  const first = series[0];
  const last = series[series.length - 1];
  const middle = series[Math.floor((series.length - 1) / 2)];
  const ticks = [first?.day, series.length > 7 ? middle?.day : undefined, last?.day].filter(
    (day): day is string => Boolean(day),
  );

  return (
    <section className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-border sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-base font-medium text-foreground">Views over time</h3>
        <button
          type="button"
          onClick={() => setAsTable((value) => !value)}
          className="min-h-9 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {asTable ? "View as chart" : "View as table"}
        </button>
      </div>

      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Last {series.length} days</span>
        <br />
        {formatCount(totalViews)} {totalViews === 1 ? "view" : "views"} ·{" "}
        {formatCount(totals.qr)} QR · {formatCount(totals.link)} link ·{" "}
        {formatCount(totals.clicks)} {clickNoun}
      </p>

      {asTable ? (
        <div className="max-h-72 overflow-y-auto rounded-lg bg-well/50">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">QR</th>
                <th className="px-3 py-2 text-right font-medium">Link</th>
                <th className="px-3 py-2 text-right font-medium capitalize">{clickNoun}</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...series].reverse().map((point) => (
                <tr key={point.day} className="border-t border-border/60">
                  <td className="px-3 py-1.5 text-foreground">{dayLabel(point.day)}</td>
                  {point.tracked ? (
                    <>
                      <td className="px-3 py-1.5 text-right">{point.qr}</td>
                      <td className="px-3 py-1.5 text-right">{point.link}</td>
                      <td className="px-3 py-1.5 text-right">{point.clicks}</td>
                    </>
                  ) : (
                    <td colSpan={3} className="px-3 py-1.5 text-right text-muted-foreground">
                      Not tracked yet
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="h-[200px] w-full @min-[30rem]:h-[260px] [&_svg:focus]:outline-none [&_svg:focus-visible]:rounded-md [&_svg:focus-visible]:outline-2 [&_svg:focus-visible]:outline-offset-4 [&_svg:focus-visible]:outline-ring">
          <BarChart
            responsive
            data={series}
            style={{ width: "100%", height: "100%" }}
            margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
            barCategoryGap={series.length > 31 ? "12%" : "24%"}
            title="Views per day"
            desc={`QR scans and link visits per day over the last ${series.length} days`}
          >
            <CartesianGrid vertical={false} stroke={CHART.grid} />
            {untracked.length > 0 ? (
              <ReferenceArea
                x1={untracked[0]!.day}
                x2={untracked[untracked.length - 1]!.day}
                fill={CHART.untracked}
                fillOpacity={0.6}
                ifOverflow="visible"
              />
            ) : null}
            <XAxis
              dataKey="day"
              ticks={ticks}
              interval={0}
              tick={(props) => (
                <EdgeTick {...props} first={first?.day ?? ""} last={last?.day ?? ""} />
              )}
              tickLine={false}
              axisLine={{ stroke: CHART.axis }}
            />
            <YAxis
              width={32}
              domain={[0, top]}
              ticks={[0, top / 2, top]}
              tickFormatter={(value: number) => formatCount(value)}
              tick={CHART.tick}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={CHART.cursor}
              isAnimationActive={false}
              content={(props) => <DayTooltip {...props} clickNoun={clickNoun} />}
            />
            <Bar
              dataKey="qr"
              name={SERIES.qr.label}
              stackId="views"
              fill={SERIES.qr.color}
              maxBarSize={CHART.maxBarSize}
              shape={qrShape}
              isAnimationActive={animate}
            />
            <Bar
              dataKey="link"
              name={SERIES.link.label}
              stackId="views"
              fill={SERIES.link.color}
              maxBarSize={CHART.maxBarSize}
              shape={linkShape}
              isAnimationActive={animate}
            />
          </BarChart>
        </div>
      )}

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" aria-label="Legend">
        <li className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-[3px]" style={{ background: SERIES.qr.color }} aria-hidden />
          {SERIES.qr.label}
        </li>
        <li className="inline-flex items-center gap-2">
          <span className="size-2.5 rounded-[3px]" style={{ background: SERIES.link.color }} aria-hidden />
          {SERIES.link.label}
        </li>
        {untracked.length > 0 ? (
          <li className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-[3px] bg-well shadow-border" aria-hidden />
            Not tracked yet (before {dayLabel(trackedDay, "MMM d")})
          </li>
        ) : null}
      </ul>
    </section>
  );
}
