// Not creations.ts: public pages load this file, and that one brings the phone library.
import { isCreationId, isItemId } from "./page-view.ts";

/**
 * Page analytics: what a visitor's browser may report, and how the server
 * reads the rest from the request. Everything here is pure and shared by the
 * public pages, the /api/e route, the stats functions and the tests.
 *
 * Nothing identifies a visitor: no cookies, no IPs, no full referrer URLs.
 */

/** Identicuz QR codes open `<page>?s=q`, so a scan can be told from a link. */
export const QR_PARAM = "s";
export const QR_VALUE = "q";

export function qrUrl(pageUrl: string): string {
  try {
    const url = new URL(pageUrl);
    url.searchParams.set(QR_PARAM, QR_VALUE);
    return url.toString();
  } catch {
    return pageUrl;
  }
}

/**
 * A page counts as older than its tracking when counting began more than a
 * minute after it was created: it existed before analytics did. Such a page
 * may have QR codes in the wild without the scan marker. (New pages get
 * both timestamps from the same insert.)
 */
export function predatesTracking(createdAt: string, trackedSince: string): boolean {
  return Date.parse(trackedSince) - Date.parse(createdAt) > 60_000;
}

/**
 * Whether the period before the chosen range can be compared against: only
 * when tracking already covered all of it (days are `YYYY-MM-DD`). Otherwise
 * its zeros mean "not counted", not "no visits".
 */
export function hasComparablePeriod(previousStart: string, trackedDay: string): boolean {
  return trackedDay <= previousStart;
}

export type EventType = "view" | "click" | "action";
export type EventSource = "qr" | "link";

/** How the visit arrived: the page's own link (/l/<id>), /@name, or a permanent code (/h/<code>). */
export type EventEntry = "page" | "username" | "code";

const ENTRIES: readonly EventEntry[] = ["page", "username", "code"];
export const CONTACT_ACTIONS = ["call", "email", "website", "save", "map"] as const;
export type ContactAction = (typeof CONTACT_ACTIONS)[number];

/**
 * How a visitor shared a page (the Share button, on every public page):
 * the system share sheet, a copied link, its QR code, or an app.
 */
export const SHARE_CHANNELS = [
  "native",
  "copy",
  "qr",
  "email",
  "whatsapp",
  "x",
  "linkedin",
  "facebook",
] as const;
export type ShareChannel = (typeof SHARE_CHANNELS)[number];

/** Shares are stored as actions labelled this way (no extra column). */
export const SHARE_LABEL = "share";
/** A share's channel goes in target_url, prefixed so it can't pass for an address. */
export const SHARE_PREFIX = "share:";

export function isShareChannel(value: unknown): value is ShareChannel {
  return SHARE_CHANNELS.includes(value as ShareChannel);
}

export const RANGE_DAYS = [7, 30, 90] as const;
export type RangeDays = (typeof RANGE_DAYS)[number];

export function isRangeDays(value: unknown): value is RangeDays {
  return RANGE_DAYS.includes(value as RangeDays);
}

const TAG_MAX = 64;
const HOST_MAX = 100;
const PLACE_MAX = 80;
const LINK_INDEX_MAX = 32;

/** What the browser sends to /api/e (kept short: it rides every visit). */
export type EventBody = {
  id: string;
  type: EventType;
  source: EventSource;
  /** view: document.referrer (reduced to a host on the server). */
  ref?: string;
  /** view: utm_source / utm_medium / utm_campaign from the address. */
  utm?: { s?: string; m?: string; c?: string };
  /** click: the tapped item's id (a link or a social profile). */
  target?: string;
  /** click: the link's position, for pages loaded before item ids existed. */
  index?: number;
  /** action: what was tapped on a contact page, or "share" (any page). */
  action?: ContactAction | typeof SHARE_LABEL;
  /** action "share": how it was shared. */
  channel?: ShareChannel;
  /** How the visit arrived; older pages don't send it. */
  entry?: EventEntry;
};

export type CleanEvent = {
  creationId: string;
  type: EventType;
  source: EventSource;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  /** click: the tapped item's id; resolved against the page on the server. */
  targetId: string | null;
  linkIndex: number | null;
  action: ContactAction | typeof SHARE_LABEL | null;
  /** A share's channel (action "share" only). */
  channel: ShareChannel | null;
  /** How the visit arrived, or null when the page didn't say. */
  entry: EventEntry | null;
};

/** Drops control characters (C0 and DEL). */
function stripControls(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code >= 0x20 && code !== 0x7f) out += char;
  }
  return out;
}

function cleanTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = stripControls(value).trim().slice(0, TAG_MAX);
  return cleaned || null;
}

/** Validate a beacon body. Anything unexpected is dropped, not repaired. */
export function sanitizeEvent(body: unknown, ownHost: string): CleanEvent | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Partial<Record<keyof EventBody, unknown>>;
  if (!isCreationId(raw.id)) return null;
  const type = raw.type;
  if (type !== "view" && type !== "click" && type !== "action") return null;
  const source: EventSource = raw.source === "qr" ? "qr" : "link";
  const event: CleanEvent = {
    creationId: raw.id,
    type,
    source,
    referrerHost: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    targetId: null,
    linkIndex: null,
    action: null,
    channel: null,
    entry: ENTRIES.includes(raw.entry as EventEntry) ? (raw.entry as EventEntry) : null,
  };
  if (type === "view") {
    event.referrerHost = referrerHost(raw.ref, ownHost);
    const utm = (raw.utm && typeof raw.utm === "object" ? raw.utm : {}) as Record<
      string,
      unknown
    >;
    event.utmSource = cleanTag(utm.s);
    event.utmMedium = cleanTag(utm.m);
    event.utmCampaign = cleanTag(utm.c);
  } else if (type === "click") {
    const index = raw.index;
    const validIndex =
      typeof index === "number" && Number.isInteger(index) && index >= 0 && index < LINK_INDEX_MAX;
    event.targetId = isItemId(raw.target) ? raw.target : null;
    event.linkIndex = validIndex ? index : null;
    if (event.targetId === null && event.linkIndex === null) return null;
  } else if (raw.action === SHARE_LABEL) {
    if (!isShareChannel(raw.channel)) return null;
    event.action = SHARE_LABEL;
    event.channel = raw.channel;
  } else {
    if (!CONTACT_ACTIONS.includes(raw.action as ContactAction)) return null;
    event.action = raw.action as ContactAction;
  }
  return event;
}

/**
 * Where a visit came from, as a bare host ("instagram.com"). Identicuz's own
 * pages and anything unparseable count as direct (null). Android apps send
 * `android-app://<package>/`, kept as the package name.
 */
export function referrerHost(value: unknown, ownHost: string): string | null {
  if (typeof value !== "string" || !value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!["http:", "https:", "android-app:"].includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (!host || host === ownHost.toLowerCase().replace(/^www\./, "")) return null;
  return host.slice(0, HOST_MAX);
}

export type DeviceClass = "mobile" | "tablet" | "desktop";

export type UserAgentInfo = { device: DeviceClass; os: string; browser: string };

/** Coarse families only: enough for a chart, too little to fingerprint. */
export function parseUserAgent(ua: string): UserAgentInfo {
  const device: DeviceClass = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua)
    ? "tablet"
    : /Mobi|iPhone|iPod|Android/i.test(ua)
      ? "mobile"
      : "desktop";

  const os = /iPhone|iPad|iPod/i.test(ua)
    ? "iOS"
    : /Android/i.test(ua)
      ? "Android"
      : /Windows/i.test(ua)
        ? "Windows"
        : /CrOS/i.test(ua)
          ? "ChromeOS"
          : /Mac OS X|Macintosh/i.test(ua)
            ? "macOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Other";

  // In-app browsers first: they also claim to be Safari or Chrome.
  const browser = /Instagram/i.test(ua)
    ? "Instagram"
    : /FBAN|FBAV|FB_IAB/i.test(ua)
      ? "Facebook"
      : /musical_ly|BytedanceWebview|TikTok/i.test(ua)
        ? "TikTok"
        : /Edg(e|A|iOS)?\//i.test(ua)
          ? "Edge"
          : /OPR\/|Opera/i.test(ua)
            ? "Opera"
            : /SamsungBrowser/i.test(ua)
              ? "Samsung Internet"
              : /Firefox|FxiOS/i.test(ua)
                ? "Firefox"
                : /Chrome|CriOS/i.test(ua)
                  ? "Chrome"
                  : /Safari/i.test(ua)
                    ? "Safari"
                    : "Other";

  return { device, os, browser };
}

const BOT =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegrambot|slackbot|slack-imgproxy|discordbot|skypeuripreview|preview|embedly|headless|lighthouse|pingdom|uptime|monitor|curl\/|wget|python|httpclient|okhttp|go-http|java\/|node-fetch|axios/i;

/** Crawlers, link unfurlers, monitors and scripts. */
export function isBot(ua: string | null | undefined): boolean {
  if (!ua || ua.length < 20) return true;
  return BOT.test(ua);
}

export type Geo = { country: string | null; region: string | null; city: string | null };

function cleanPlace(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = stripControls(value).trim().slice(0, PLACE_MAX);
  return cleaned || null;
}

/**
 * Where the request came from, as Cloudflare sees it: `request.cf` on Workers,
 * else the visitor location headers. Locally both are missing and every field
 * is null. "XX" (unknown) and "T1" (Tor) aren't countries.
 */
export function requestGeo(request: {
  headers: Headers;
  cf?: { country?: unknown; region?: unknown; city?: unknown };
}): Geo {
  const { cf, headers } = request;
  const code = String(cf?.country ?? headers.get("cf-ipcountry") ?? "").trim().toUpperCase();
  const country = /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : null;
  return {
    country,
    region: cleanPlace(cf?.region ?? headers.get("cf-region")),
    city: cleanPlace(cf?.city ?? headers.get("cf-ipcity")),
  };
}

/** The UTC calendar day of `now`, the unit visitor hashes rotate on. */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** Change against the previous period, as a whole percent (null: no base). */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** "1,240" up to 10k, then "12.4k". */
export function formatCount(value: number): string {
  if (value < 10_000) return value.toLocaleString("en-US");
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  })
    .format(value)
    .toLowerCase();
}
