import { createServerFn } from "@tanstack/react-start";
import {
  SHARE_CHANNELS,
  SHARE_LABEL,
  SHARE_PREFIX,
  hasComparablePeriod,
  isRangeDays,
  predatesTracking,
  type ContactAction,
  type RangeDays,
  type ShareChannel,
} from "@/lib/analytics";
import {
  contactTargets,
  creationPath,
  isCreationId,
  linksTargets,
  parseContactData,
  parseLinksData,
  type CreationKind,
} from "@/lib/creations";
import { LOCKED_MESSAGE } from "@/lib/creations.functions";
import { isImageId } from "@/lib/images";

/**
 * Owner-only reads over `page_events`. Days are the viewer's calendar days
 * (their browser's time zone), so "today" on the chart is their today.
 */

const NOT_YOURS = "This page belongs to a different passcode.";

async function db() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

async function session() {
  const { getSession } = await import("@/lib/session.server");
  return getSession();
}

type Sql = Awaited<ReturnType<typeof db>>;

/** An IANA zone both the browser and Postgres know; anything else is UTC. */
function cleanTimeZone(value: unknown): string {
  if (typeof value !== "string" || value.length > 64) return "UTC";
  if (value === "UTC") return value;
  try {
    return Intl.supportedValuesOf("timeZone").includes(value) ? value : "UTC";
  } catch {
    return "UTC";
  }
}

function cleanDays(value: unknown): RangeDays {
  return isRangeDays(value) ? value : 7;
}

type OwnedPage = {
  id: string;
  kind: CreationKind;
  title: string;
  data: string;
  logo_image_id: string | null;
  created_at: string | Date;
  tracked_since: string | Date;
};

async function ownedPage(sql: Sql, id: unknown): Promise<OwnedPage> {
  const current = await session();
  if (!current) throw new Error(LOCKED_MESSAGE);
  if (!isCreationId(id)) throw new Error("This page doesn't exist.");
  const rows = await sql<OwnedPage & { library_id: string }>`
    select id, library_id, kind, title, data, logo_image_id, created_at, tracked_since
    from creations where id = ${id}
  `;
  const row = rows[0];
  if (!row || row.library_id !== current.libraryId) throw new Error(NOT_YOURS);
  return row;
}

/** `YYYY-MM-DD` plus `delta` days, in plain calendar arithmetic. */
function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + delta)).toISOString().slice(0, 10);
}

async function todayIn(sql: Sql, tz: string): Promise<string> {
  const rows = await sql<{ today: string }>`
    select (now() at time zone ${tz})::date::text as today
  `;
  return rows[0]!.today;
}

// ---------- one page: overview

export type PeriodTotals = {
  views: number;
  uniques: number;
  qr: number;
  link: number;
  /** Link clicks, or taps on a contact page (call, email, website, save). */
  clicks: number;
  clickers: number;
};

export type DayPoint = {
  day: string;
  qr: number;
  link: number;
  clicks: number;
  /** False for days before counting began: their zeros mean "not counted". */
  tracked: boolean;
};

export type LinkStat = {
  label: string;
  url: string;
  clicks: number;
  people: number;
  /** No longer on the page, but clicked in this range. */
  removed: boolean;
};

export type ActionStat = { action: ContactAction; count: number; people: number };
/** How often the page was shared, by channel (every channel listed, zeros included). */
export type ShareStat = { channel: ShareChannel; count: number; people: number };

export type CreationStats = {
  id: string;
  kind: CreationKind;
  title: string;
  path: string;
  logoImageId: string | null;
  createdAt: string;
  /** When counting began for this page (see migration 0006). */
  trackedSince: string;
  /** `trackedSince` as a calendar day in the viewer's time zone. */
  trackedDay: string;
  /** The page existed before analytics: older QR codes lack the scan marker. */
  predatesTracking: boolean;
  days: RangeDays;
  today: string;
  current: PeriodTotals;
  previous: PeriodTotals;
  /** False when tracking didn't cover the whole previous period. */
  comparable: boolean;
  series: DayPoint[];
  links: LinkStat[];
  actions: ActionStat[];
  shares: ShareStat[];
  lastActivity: string | null;
};

const EMPTY_TOTALS: PeriodTotals = { views: 0, uniques: 0, qr: 0, link: 0, clicks: 0, clickers: 0 };

export const getCreationStats = createServerFn({ method: "GET" })
  .validator((input: { id: string; days?: number; tz?: string }) => input)
  .handler(async ({ data }): Promise<CreationStats> => {
    const sql = await db();
    const page = await ownedPage(sql, data.id);
    const days = cleanDays(data.days);
    const tz = cleanTimeZone(data.tz);
    const today = await todayIn(sql, tz);
    const tracked = await sql<{ day: string }>`
      select (${new Date(page.tracked_since).toISOString()}::timestamptz at time zone ${tz})::date::text as day
    `;
    const trackedDay = tracked[0]!.day;
    const start = addDays(today, -(days - 1));
    const prevStart = addDays(start, -days);
    // Index-friendly lower bound with a day of slack for time-zone offsets.
    const since = new Date(Date.parse(`${prevStart}T00:00:00Z`) - 86_400_000).toISOString();

    const totals = await sql<PeriodTotals & { period: "current" | "previous" }>`
      select
        case when day >= ${start}::date then 'current' else 'previous' end as period,
        count(*) filter (where type = 'view') as views,
        count(distinct day::text || visitor) filter (where type = 'view') as uniques,
        count(*) filter (where type = 'view' and source = 'qr') as qr,
        count(*) filter (where type = 'view' and source = 'link') as link,
        count(*) filter (where type = 'click' or (type = 'action' and target_label <> 'share')) as clicks,
        count(distinct day::text || visitor) filter (
          where type = 'click' or (type = 'action' and target_label <> 'share')
        ) as clickers
      from (
        select type, source, target_label, visitor, (created_at at time zone ${tz})::date as day
        from page_events
        where creation_id = ${page.id} and created_at >= ${since}::timestamptz
      ) e
      where day >= ${prevStart}::date and day <= ${today}::date
      group by 1
    `;
    const current = totals.find((row) => row.period === "current");
    const previous = totals.find((row) => row.period === "previous");
    const strip = (row: (PeriodTotals & { period?: string }) | undefined): PeriodTotals => {
      if (!row) return { ...EMPTY_TOTALS };
      const { views, uniques, qr, link, clicks, clickers } = row;
      return { views, uniques, qr, link, clicks, clickers };
    };

    const byDay = await sql<DayPoint>`
      select
        (created_at at time zone ${tz})::date::text as day,
        count(*) filter (where type = 'view' and source = 'qr') as qr,
        count(*) filter (where type = 'view' and source = 'link') as link,
        count(*) filter (where type = 'click' or (type = 'action' and target_label <> 'share')) as clicks
      from page_events
      where creation_id = ${page.id}
        and created_at >= ${since}::timestamptz
        and (created_at at time zone ${tz})::date >= ${start}::date
      group by 1
    `;
    const points = new Map(byDay.map((row) => [row.day, row]));
    const series: DayPoint[] = Array.from({ length: days }, (_, index) => {
      const day = addDays(start, index);
      const point = points.get(day);
      return {
        day,
        qr: point?.qr ?? 0,
        link: point?.link ?? 0,
        clicks: point?.clicks ?? 0,
        tracked: day >= trackedDay,
      };
    });

    const targets = await sql<{
      type: string;
      target_url: string | null;
      target_label: string | null;
      clicks: number;
      people: number;
    }>`
      select type, target_url,
        (array_agg(target_label order by created_at desc))[1] as target_label,
        count(*) as clicks,
        count(distinct (created_at at time zone ${tz})::date::text || visitor) as people
      from page_events
      where creation_id = ${page.id}
        and type <> 'view'
        and created_at >= ${since}::timestamptz
        and (created_at at time zone ${tz})::date >= ${start}::date
      group by type, target_url, case when type = 'action' then target_label end
    `;

    // Every link and profile on the page now (unclicked ones too), then removed
    // ones. A profile shows under its platform's name. Contact pages list their
    // extra links and profiles here, beside the taps below.
    const clicked = new Map(
      targets
        .filter((row) => row.type === "click" && row.target_url)
        .map((row) => [row.target_url!, row]),
    );
    const contact = page.kind === "contact" ? parseContactData(page.data) : null;
    const onPage =
      page.kind === "links"
        ? linksTargets(parseLinksData(page.data))
        : contact
          ? contactTargets(contact)
          : [];
    const links: LinkStat[] = [];
    for (const target of onPage) {
      if (links.some((link) => link.url === target.url)) continue; // counted by address
      const row = clicked.get(target.url);
      clicked.delete(target.url);
      links.push({
        label: target.label,
        url: target.url,
        clicks: row?.clicks ?? 0,
        people: row?.people ?? 0,
        removed: false,
      });
    }
    for (const row of clicked.values()) {
      links.push({
        label: row.target_label ?? row.target_url!,
        url: row.target_url!,
        clicks: row.clicks,
        people: row.people,
        removed: true,
      });
    }
    links.sort((a, b) => Number(a.removed) - Number(b.removed) || b.clicks - a.clicks);

    let actions: ActionStat[] = [];
    if (page.kind === "contact") {
      actions = (["save", "call", "email", "website", "map"] as const).map((action) => {
        const row = targets.find((t) => t.type === "action" && t.target_label === action);
        return { action, count: row?.clicks ?? 0, people: row?.people ?? 0 };
      });
    }

    // Shares are actions labelled "share" with the channel in target_url.
    const shares: ShareStat[] = SHARE_CHANNELS.map((channel) => {
      const row = targets.find(
        (t) =>
          t.type === "action" &&
          t.target_label === SHARE_LABEL &&
          t.target_url === `${SHARE_PREFIX}${channel}`,
      );
      return { channel, count: row?.clicks ?? 0, people: row?.people ?? 0 };
    });

    const last = await sql<{ at: string | Date | null }>`
      select max(created_at) as at from page_events where creation_id = ${page.id}
    `;

    return {
      id: page.id,
      kind: page.kind,
      title: page.title.trim(),
      path: creationPath(page.kind, page.id),
      logoImageId: isImageId(page.logo_image_id) ? page.logo_image_id : null,
      createdAt: new Date(page.created_at).toISOString(),
      trackedSince: new Date(page.tracked_since).toISOString(),
      trackedDay,
      predatesTracking: predatesTracking(
        new Date(page.created_at).toISOString(),
        new Date(page.tracked_since).toISOString(),
      ),
      days,
      today,
      current: strip(current),
      previous: strip(previous),
      comparable: hasComparablePeriod(prevStart, trackedDay),
      series,
      links,
      actions,
      shares,
      lastActivity: last[0]?.at ? new Date(last[0].at).toISOString() : null,
    };
  });

// ---------- one page: insights

export type Slice = { name: string; views: number };

export type CreationInsights = {
  days: RangeDays;
  /** "QR code", "Direct", then referring sites. */
  sources: Slice[];
  campaigns: Slice[];
  devices: Slice[];
  systems: Slice[];
  browsers: Slice[];
  countries: Slice[];
  cities: Slice[];
  /** [weekday 0 = Monday][hour 0–23] → views, in the viewer's time zone. */
  hours: number[][];
};

/** Breakdown columns are fixed names, never user input. */
const BREAKDOWNS = {
  devices: "device",
  systems: "os",
  browsers: "browser",
  countries: "country",
} as const;

export const getCreationInsights = createServerFn({ method: "GET" })
  .validator((input: { id: string; days?: number; tz?: string }) => input)
  .handler(async ({ data }): Promise<CreationInsights> => {
    const sql = await db();
    const page = await ownedPage(sql, data.id);
    const days = cleanDays(data.days);
    const tz = cleanTimeZone(data.tz);
    const today = await todayIn(sql, tz);
    const start = addDays(today, -(days - 1));
    const since = new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000).toISOString();
    // Shared filter: this page's views within the range, in the viewer's days.
    const where = `creation_id = $1 and type = 'view' and created_at >= $2::timestamptz
      and (created_at at time zone $3)::date >= $4::date`;
    const params = [page.id, since, tz, start];

    const sources = await sql.query<Slice>(
      `select case when source = 'qr' then 'QR code'
                   when referrer_host is null then 'Direct'
                   else referrer_host end as name,
              count(*) as views
       from page_events where ${where}
       group by 1 order by views desc, name limit 20`,
      params,
    );
    const campaigns = await sql.query<Slice>(
      `select concat_ws(' · ', utm_campaign, utm_source, utm_medium) as name, count(*) as views
       from page_events
       where ${where} and coalesce(utm_campaign, utm_source, utm_medium) is not null
       group by 1 order by views desc, name limit 20`,
      params,
    );
    const breakdown = async (column: (typeof BREAKDOWNS)[keyof typeof BREAKDOWNS]) =>
      sql.query<Slice>(
        `select coalesce(${column}, 'Unknown') as name, count(*) as views
         from page_events where ${where}
         group by 1 order by views desc, name limit 50`,
        params,
      );
    const cities = await sql.query<Slice>(
      `select concat_ws(', ', city, country) as name, count(*) as views
       from page_events where ${where} and city is not null
       group by 1 order by views desc, name limit 50`,
      params,
    );
    const hourRows = await sql.query<{ dow: number; hour: number; views: number }>(
      `select extract(isodow from created_at at time zone $3)::int as dow,
              extract(hour from created_at at time zone $3)::int as hour,
              count(*) as views
       from page_events where ${where}
       group by 1, 2`,
      params,
    );
    const hours = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
    for (const row of hourRows) hours[row.dow - 1]![row.hour] = row.views;

    return {
      days,
      sources,
      campaigns,
      devices: await breakdown(BREAKDOWNS.devices),
      systems: await breakdown(BREAKDOWNS.systems),
      browsers: await breakdown(BREAKDOWNS.browsers),
      countries: await breakdown(BREAKDOWNS.countries),
      cities,
      hours,
    };
  });

// ---------- every page: the week at a glance (My creations)

export type LibraryStats = {
  /** Last 7 days, oldest first. */
  days: string[];
  totals: { views: number; qr: number; clicks: number };
  pages: Record<string, { views: number; series: number[] }>;
};

export const getLibraryStats = createServerFn({ method: "GET" })
  .validator((input: { tz?: string }) => input)
  .handler(async ({ data }): Promise<LibraryStats | null> => {
    const current = await session();
    if (!current) return null;
    const sql = await db();
    const tz = cleanTimeZone(data.tz);
    const today = await todayIn(sql, tz);
    const start = addDays(today, -6);
    const since = new Date(Date.parse(`${start}T00:00:00Z`) - 86_400_000).toISOString();
    const rows = await sql<{ id: string; day: string; views: number; qr: number; clicks: number }>`
      select e.creation_id as id,
        (e.created_at at time zone ${tz})::date::text as day,
        count(*) filter (where e.type = 'view') as views,
        count(*) filter (where e.type = 'view' and e.source = 'qr') as qr,
        count(*) filter (
          where e.type = 'click' or (e.type = 'action' and e.target_label <> 'share')
        ) as clicks
      from page_events e
      join creations c on c.id = e.creation_id
      where c.library_id = ${current.libraryId}
        and e.created_at >= ${since}::timestamptz
        and (e.created_at at time zone ${tz})::date >= ${start}::date
      group by 1, 2
    `;
    const days = Array.from({ length: 7 }, (_, index) => addDays(start, index));
    const totals = { views: 0, qr: 0, clicks: 0 };
    const pages: LibraryStats["pages"] = {};
    for (const row of rows) {
      const index = days.indexOf(row.day);
      if (index < 0) continue;
      const entry = (pages[row.id] ??= { views: 0, series: Array<number>(7).fill(0) });
      entry.views += row.views;
      entry.series[index] = row.views;
      totals.views += row.views;
      totals.qr += row.qr;
      totals.clicks += row.clicks;
    }
    return { days, totals, pages };
  });
