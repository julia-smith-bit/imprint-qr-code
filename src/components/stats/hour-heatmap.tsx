import { formatCount } from "@/lib/analytics";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function hourLabel(hour: number): string {
  const suffix = hour < 12 ? "a" : "p";
  return `${hour % 12 === 0 ? 12 : hour % 12}${suffix}`;
}

/** One hue (ink) from the well colour up: more views, darker cell. */
function cellColor(value: number, max: number): string {
  if (value <= 0 || max <= 0) return "var(--color-well)";
  const share = 20 + Math.round((value / max) * 80);
  return `color-mix(in oklab, var(--color-foreground) ${share}%, var(--color-well))`;
}

function Cell({ day, hour, value, max }: { day: number; hour: number; value: number; max: number }) {
  return (
    <span
      className="block h-full rounded-[3px]"
      style={{ backgroundColor: cellColor(value, max) }}
      title={`${DAYS[day]} ${hourLabel(hour)}: ${formatCount(value)} ${value === 1 ? "view" : "views"}`}
    />
  );
}

/**
 * Views by weekday and hour, in the viewer's time zone. 7 rows × 24 hours on
 * a wide panel; on a narrow one it turns to 24 rows × 7 days so cells stay
 * readable without sideways scrolling.
 */
export function HourHeatmap({ hours }: { hours: number[][] }) {
  const max = Math.max(0, ...hours.flat());
  let best = { day: 0, hour: 0, value: 0 };
  hours.forEach((row, day) =>
    row.forEach((value, hour) => {
      if (value > best.value) best = { day, hour, value };
    }),
  );

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:p-5">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium text-foreground">When people visit</h3>
        <p className="text-sm text-muted-foreground">
          {max > 0
            ? `Busiest: ${DAYS[best.day]} around ${hourLabel(best.hour)}m, in your time zone.`
            : "No visits in this range yet."}
        </p>
      </div>

      {/* Wide: days down, hours across. */}
      <div className="hidden @min-[30rem]:block" aria-hidden>
        <div className="grid grid-cols-[2.25rem_repeat(24,minmax(0,1fr))] gap-[3px]">
          {hours.map((row, day) => (
            <div key={DAYS[day]} className="contents">
              <span className="text-xs leading-4 text-muted-foreground">{DAYS[day]}</span>
              {row.map((value, hour) => (
                <span key={hour} className="h-4">
                  <Cell day={day} hour={hour} value={value} max={max} />
                </span>
              ))}
            </div>
          ))}
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={hour} className="text-center text-[10px] leading-4 text-muted-foreground">
              {hour % 6 === 0 ? hourLabel(hour) : ""}
            </span>
          ))}
        </div>
      </div>

      {/* Narrow: hours down, days across. */}
      <div className="@min-[30rem]:hidden" aria-hidden>
        <div className="grid grid-cols-[2.25rem_repeat(7,minmax(0,1fr))] gap-[3px]">
          <span />
          {DAYS.map((day) => (
            <span key={day} className="text-center text-xs leading-5 text-muted-foreground">
              {day.charAt(0)}
            </span>
          ))}
          {Array.from({ length: 24 }, (_, hour) => (
            <div key={hour} className="contents">
              <span className="text-xs leading-4 text-muted-foreground">
                {hour % 3 === 0 ? hourLabel(hour) : ""}
              </span>
              {hours.map((row, day) => (
                <span key={day} className="h-4">
                  <Cell day={day} hour={hour} value={row[hour] ?? 0} max={max} />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end text-xs text-muted-foreground" aria-hidden>
        Fewer
        {[0, 0.25, 0.5, 0.75, 1].map((step) => (
          <span
            key={step}
            className="size-3 rounded-[3px]"
            style={{ backgroundColor: cellColor(step === 0 ? 0 : step * 100, 100) }}
          />
        ))}
        More
      </div>
    </section>
  );
}
