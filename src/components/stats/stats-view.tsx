import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ElementType,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import { format, formatDistanceToNow, parseISO } from "date-fns";
import {
  Check,
  CircleHelp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  QrCode,
  Share,
  UserRound,
  UserRoundPlus,
  X,
} from "lucide-react";
import { MiniMark, imageSrc } from "@/components/public-page";
import { SocialIcon } from "@/components/social-icon";
import { Button } from "@/components/ui/button";
import { BarList, type BarRow } from "@/components/stats/bar-list";
import { HourHeatmap } from "@/components/stats/hour-heatmap";
import { KpiTiles, SplitBar } from "@/components/stats/kpi-tiles";
import { Segmented } from "@/components/stats/segmented";
import { ANALYTICS_CHAPTER } from "@/components/tours/chapters";
import { useTourChapter } from "@/components/tours/use-tour-chapter";
import {
  RANGE_DAYS,
  type ContactAction,
  type RangeDays,
  type ShareChannel,
} from "@/lib/analytics";
import {
  getCreationInsights,
  getCreationStats,
  type CreationInsights,
  type CreationStats,
  type Slice,
} from "@/lib/analytics.functions";
import type { CreationKind } from "@/lib/creations";
import { linkHost } from "@/lib/creations";
import { cn } from "@/lib/utils";

// Recharts loads with the panel, never with the My creations list.
const TrendChart = lazy(() =>
  import("@/components/stats/trend-chart").then((module) => ({ default: module.TrendChart })),
);

/** What the header can show before the numbers arrive (from the list). */
export type StatsPage = {
  title: string;
  kind: CreationKind;
  logoImageId: string | null;
  path: string;
};

type Tab = "overview" | "insights";

const RANGE_OPTIONS = RANGE_DAYS.map((days) => ({ value: days, label: `${days}d` }));
const TAB_OPTIONS = [
  { value: "overview" as const, label: "Overview" },
  { value: "insights" as const, label: "Insights" },
];

/** How the page was shared (the Share button on the page), with each way's icon. */
const SHARE_CHANNEL_ROWS: Record<ShareChannel, { label: string; icon: ReactNode }> = {
  native: { label: "Share sheet", icon: <Share className="size-4" aria-hidden /> },
  copy: { label: "Copied link", icon: <Copy className="size-4" aria-hidden /> },
  qr: { label: "QR code", icon: <QrCode className="size-4" aria-hidden /> },
  email: { label: "Email", icon: <Mail className="size-4" aria-hidden /> },
  whatsapp: { label: "WhatsApp", icon: <SocialIcon platform="whatsapp" className="size-4" /> },
  x: { label: "X", icon: <SocialIcon platform="x" className="size-4" /> },
  linkedin: { label: "LinkedIn", icon: <SocialIcon platform="linkedin" className="size-4" /> },
  facebook: { label: "Facebook", icon: <SocialIcon platform="facebook" className="size-4" /> },
};

const ACTIONS: Record<ContactAction, { label: string; Icon: ElementType }> = {
  save: { label: "Save contact", Icon: UserRoundPlus },
  call: { label: "Call", Icon: Phone },
  email: { label: "Email", Icon: Mail },
  website: { label: "Website", Icon: Globe },
  map: { label: "Open in Maps", Icon: MapPin },
};

/** Where shared links point: the deployed site, never a dev host. */
function publicOrigin(): string {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined;
  return configured?.trim().replace(/\/+$/, "") || window.location.origin;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function timeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

const DEVICE_NAMES: Record<string, string> = {
  mobile: "Phone",
  tablet: "Tablet",
  desktop: "Computer",
};

function sliceRows(slices: Slice[], rename?: (name: string) => string): BarRow[] {
  return slices.map((slice) => ({
    key: slice.name,
    name: rename ? rename(slice.name) : slice.name,
    value: slice.views,
  }));
}

function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn("animate-pulse rounded-2xl bg-well motion-reduce:animate-none", className)}
    />
  );
}

/**
 * Analytics for one page. Renders the same in the bottom sheet and the side
 * panel; layout follows the panel's own width (container queries), not the
 * screen's.
 */
export function StatsView({
  id,
  page,
  Title,
  onClose,
  scrollable = true,
}: {
  id: string;
  page: StatsPage | null;
  /** The heading element: the drawer's own Title in a sheet, h2 otherwise. */
  Title: ElementType;
  onClose: () => void;
  /** False while a sheet sits at its first snap point (the sheet drags). */
  scrollable?: boolean;
}) {
  const [days, setDays] = useState<RangeDays>(7);
  const [tab, setTab] = useState<Tab>("overview");
  const [stats, setStats] = useState<CreationStats | null>(null);
  const [insights, setInsights] = useState<CreationInsights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // In the bottom sheet the tour stays inside it: the sheet keeps focus and
  // clicks to itself.
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSheet(rootRef.current?.closest<HTMLElement>("[data-vaul-drawer]") ?? null);
  }, []);
  const tour = useTourChapter(ANALYTICS_CHAPTER, stats !== null && tab === "overview", {
    container: sheet,
  });

  useEffect(() => {
    let cancelled = false;
    setStats(null);
    setError(null);
    getCreationStats({ data: { id, days, tz: timeZone() } })
      .then((result) => {
        if (!cancelled) setStats(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err, "Could not load analytics. Try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [id, days]);

  useEffect(() => {
    setInsights(null);
  }, [id, days]);

  useEffect(() => {
    if (tab !== "insights" || insights) return;
    let cancelled = false;
    getCreationInsights({ data: { id, days, tz: timeZone() } })
      .then((result) => {
        if (!cancelled) setInsights(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(errorText(err, "Could not load insights. Try again."));
      });
    return () => {
      cancelled = true;
    };
  }, [tab, id, days, insights]);

  const header: StatsPage | null = stats
    ? { title: stats.title, kind: stats.kind, logoImageId: stats.logoImageId, path: stats.path }
    : page;
  const url = header ? `${publicOrigin()}${header.path}` : null;
  const name = header?.title || (header?.kind === "contact" ? "Contact" : "Untitled");
  const clickNoun = (stats?.kind ?? header?.kind) === "contact" ? "taps" : "clicks";

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div ref={rootRef} className="@container flex h-full min-h-0 flex-col">
      <header className="flex flex-col gap-3 border-b border-border/70 px-4 pb-3 pt-3 sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-well text-muted-foreground">
            {header?.logoImageId ? (
              <img src={imageSrc(header.logoImageId)} alt="" className="max-h-9 max-w-9 object-contain" />
            ) : header?.kind === "contact" ? (
              <UserRound className="size-5" aria-hidden />
            ) : (
              <Link2 className="size-5" aria-hidden />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium uppercase tracking-mark text-muted-foreground">
              Analytics
              <span className="hidden @min-[24rem]:inline">
                {" "}
                · {header?.kind === "contact" ? "Contact" : "Link Hub"}
              </span>
            </p>
            <Title className="truncate text-lg font-medium text-foreground">{name}</Title>
          </div>
          {url ? (
            <div className="flex shrink-0 gap-1 @min-[30rem]:hidden">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => void copy()}
                aria-label={copied ? "Link copied" : "Copy link"}
              >
                {copied ? <Check /> : <Copy />}
              </Button>
              <Button asChild variant="ghost" size="icon">
                <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open page">
                  <ExternalLink />
                </a>
              </Button>
            </div>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            onClick={() => {
              setTab("overview");
              // The tiles render with the Overview tab.
              requestAnimationFrame(() => tour.start());
            }}
            aria-label="How analytics work"
            className="shrink-0"
          >
            <CircleHelp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Close analytics"
            className="-mr-2 shrink-0"
          >
            <X />
          </Button>
        </div>

        {url ? (
          <div className="hidden items-center gap-2 @min-[30rem]:flex">
            <p className="min-w-0 flex-1 truncate rounded-lg bg-well px-3 py-2 font-mono text-xs text-muted-foreground">
              {url.replace(/^https?:\/\//, "")}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Open
              </a>
            </Button>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2" data-tour="stats-range">
          <Segmented label="Date range" value={days} options={RANGE_OPTIONS} onChange={setDays} />
          <Segmented label="Section" value={tab} options={TAB_OPTIONS} onChange={setTab} />
        </div>
      </header>

      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col gap-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-5",
          scrollable ? "overflow-y-auto overscroll-contain" : "overflow-hidden",
        )}
      >
        {error ? (
          <p className="rounded-2xl bg-card px-4 py-3 text-sm text-destructive shadow-border" role="alert">
            {error}
          </p>
        ) : tab === "overview" ? (
          <Overview id={id} stats={stats} clickNoun={clickNoun} onCopy={() => void copy()} copied={copied} />
        ) : (
          <Insights id={id} days={days} insights={insights} />
        )}
      </div>
      {tour.element}
    </div>
  );
}

function Overview({
  id,
  stats,
  clickNoun,
  onCopy,
  copied,
}: {
  id: string;
  stats: CreationStats | null;
  clickNoun: string;
  onCopy: () => void;
  copied: boolean;
}) {
  if (!stats) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading analytics">
        <div className="grid grid-cols-2 gap-3 @min-[30rem]:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-[104px]" />
          ))}
        </div>
        <Skeleton className="h-[120px]" />
        <Skeleton className="h-[300px]" />
      </div>
    );
  }

  const untouched = stats.lastActivity === null;
  const trackedOn = format(parseISO(stats.trackedDay), "MMM d, yyyy");

  return (
    <div className="stagger-in flex flex-col gap-3">
      {stats.predatesTracking ? (
        <p className="rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground shadow-border">
          This page is older than its analytics: visits are counted from{" "}
          {trackedOn}. QR codes downloaded before then open the page without a
          scan marker, so their scans show as link visits. Download the code
          again to tell them apart.
        </p>
      ) : null}

      {untouched ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-8 text-center shadow-border">
          <MiniMark className="size-6 text-muted-foreground" />
          <div className="flex flex-col gap-1">
            <p className="text-base font-medium text-foreground">No visits yet</p>
            <p className="max-w-xs text-sm text-muted-foreground">
              Share the link or print the QR code. Visits show up here within
              seconds.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onCopy}>
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy link"}
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/" search={{ edit: id }}>
                <Pencil />
                Edit page
              </Link>
            </Button>
          </div>
        </section>
      ) : null}

      <KpiTiles
        data-tour="stats-kpis"
        current={stats.current}
        previous={stats.previous}
        days={stats.days}
        comparable={stats.comparable}
        clickNoun={clickNoun}
      />
      {untouched ? null : (
        <>
          <SplitBar qr={stats.current.qr} link={stats.current.link} />
          <Suspense fallback={<Skeleton className="h-[330px] @min-[30rem]:h-[390px]" />}>
            <TrendChart
              series={stats.series}
              clickNoun={clickNoun}
              trackedDay={stats.trackedDay}
            />
          </Suspense>
        </>
      )}

      {stats.kind === "contact" ? (
        <BarList
          title="Taps"
          unit="taps"
          rows={stats.actions.map((row) => {
            const { label, Icon } = ACTIONS[row.action];
            return {
              key: row.action,
              name: label,
              icon: <Icon className="size-4" aria-hidden />,
              value: row.count,
            };
          })}
        />
      ) : null}

      <BarList
        title="Shares"
        unit="shares"
        limit={8}
        empty="Nobody has shared this page yet."
        rows={stats.shares
          .filter((row) => row.count > 0)
          .sort((a, b) => b.count - a.count)
          .map((row) => ({
            key: row.channel,
            name: SHARE_CHANNEL_ROWS[row.channel].label,
            detail:
              row.people > 0 ? `${row.people} ${row.people === 1 ? "person" : "people"}` : undefined,
            icon: SHARE_CHANNEL_ROWS[row.channel].icon,
            value: row.count,
          }))}
      />

      {stats.kind === "links" || stats.links.length > 0 ? (
        <BarList
          title={stats.kind === "links" ? "Links" : "Links and profiles"}
          unit="clicks"
          limit={8}
          empty="No links on this page."
          rows={stats.links.map((link) => ({
            key: link.url,
            name: link.label,
            detail: link.removed
              ? `${linkHost(link.url)} · removed from the page`
              : `${linkHost(link.url)}${link.people > 0 ? ` · ${link.people} ${link.people === 1 ? "person" : "people"}` : ""}`,
            value: link.clicks,
          }))}
        />
      ) : null}

      <p className="px-1 text-xs text-muted-foreground">
        Counting since {trackedOn}.{" "}
        {stats.lastActivity
          ? `Last activity ${formatDistanceToNow(new Date(stats.lastActivity), { addSuffix: true })}. `
          : ""}
        Your own visits while signed in aren't counted. Visitors are counted
        anonymously, without cookies.
      </p>
    </div>
  );
}

function Insights({
  id,
  days,
  insights,
}: {
  id: string;
  days: RangeDays;
  insights: CreationInsights | null;
}) {
  if (!insights) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading insights">
        <Skeleton className="h-[220px]" />
        <Skeleton className="h-[220px]" />
        <Skeleton className="h-[260px]" />
      </div>
    );
  }
  const none = "No visits in this range yet.";
  return (
    <div className="stagger-in flex flex-col gap-3">
      <BarList title="Sources" unit="views" empty={none} rows={sliceRows(insights.sources)} />
      {insights.campaigns.length > 0 ? (
        <BarList title="Campaigns" unit="views" rows={sliceRows(insights.campaigns)} />
      ) : null}
      <div className="grid gap-3 @min-[34rem]:grid-cols-2">
        <BarList
          title="Devices"
          unit="views"
          empty={none}
          rows={sliceRows(insights.devices, (name) => DEVICE_NAMES[name] ?? name)}
        />
        <BarList title="Systems" unit="views" empty={none} rows={sliceRows(insights.systems)} />
      </div>
      <BarList title="Browsers" unit="views" empty={none} rows={sliceRows(insights.browsers)} />
      <div className="grid gap-3 @min-[34rem]:grid-cols-2">
        <BarList
          title="Countries"
          unit="views"
          empty={none}
          rows={sliceRows(insights.countries, (code) =>
            code === "Unknown" ? "Unknown" : (regionNames?.of(code) ?? code),
          )}
        />
        <BarList
          title="Cities"
          unit="views"
          empty="Cities appear once the page is visited on the live site."
          rows={sliceRows(insights.cities)}
        />
      </div>
      <HourHeatmap hours={insights.hours} />
      <div className="flex flex-col items-start gap-2 rounded-2xl bg-card p-4 shadow-border sm:p-5">
        <h3 className="text-base font-medium text-foreground">Export</h3>
        <p className="text-sm text-muted-foreground">
          Every visit and tap from the last {days} days as a spreadsheet (CSV).
        </p>
        <Button asChild variant="outline" size="sm">
          <a href={`/api/stats/${id}?days=${days}`} download>
            <Download />
            Export CSV
          </a>
        </Button>
      </div>
    </div>
  );
}
