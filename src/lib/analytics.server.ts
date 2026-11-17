import { getSql } from "@/lib/db";
import { readEnv } from "@/lib/env.server";
import { assertSameSiteRequest } from "@/lib/auth/isolation.server";
import {
  SHARE_LABEL,
  SHARE_PREFIX,
  isBot,
  requestGeo,
  parseUserAgent,
  sanitizeEvent,
} from "@/lib/analytics";
import { contactTargets, linksTargets, parseContactData, parseLinksData } from "@/lib/creations";
import { hashIp } from "@/lib/ip-hash";
import { publicEventPage } from "@/lib/public-creation";
import { allowRequest, allowRequestDb, clientKey } from "@/lib/rate-limit";
import { passcodePepper } from "@/lib/secrets.server";
import { visitorHash } from "@/lib/visitor-hash";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Raw events are kept for 13 months, enough for a year-over-year look. */
const RETENTION_MS = 395 * DAY_MS;
/** Per requester, per page: a real visitor never gets near this. */
const PAGE_LIMIT = { max: 60, windowMs: 10 * MINUTE_MS };
/** Per requester across all pages, before touching the database. */
const BURST_MAX = 120;
const DEV_SECRET = "imprint-local-dev-only-analytics-key";

function hashSecret(): string {
  return readEnv("IMPRINT_SESSION_SECRET") || DEV_SECRET;
}

/**
 * Store one beacon from a public page. Silently ignores anything that isn't a
 * real visitor on a real page: cross-site posts, bots, floods, malformed
 * bodies, unknown pages, and the page's own owner (signed in on this device).
 */
export async function recordEvent(request: Request, body: unknown): Promise<void> {
  try {
    assertSameSiteRequest();
  } catch {
    return;
  }
  const userAgent = request.headers.get("user-agent") ?? "";
  if (isBot(userAgent)) return;

  const ownHost = new URL(request.url).hostname;
  const event = sanitizeEvent(body, ownHost);
  if (!event) return;

  const ip = clientKey(request);
  const now = Date.now();
  if (!allowRequest(`ev:${ip}`, now, BURST_MAX).ok) return;

  const sql = await getSql();
  // Stored in rate_limits, so the IP is hashed first.
  const ipKey = hashIp(ip, passcodePepper());
  if (!(await allowRequestDb(sql, `ev:${ipKey}:${event.creationId}`, PAGE_LIMIT, now)).ok) return;

  // Only pages that are public right now (the library_access view) count visits.
  const page = await publicEventPage(sql, event.creationId);
  if (!page) return;

  let targetUrl: string | null = null;
  let targetLabel: string | null = null;
  if (event.type === "click") {
    // Resolved on the server from the page itself: by the tapped item's id,
    // or by position for pages that were loaded before items had ids.
    let target: { url: string; label: string } | undefined;
    if (page.kind === "links") {
      const data = parseLinksData(page.data);
      target = event.targetId
        ? linksTargets(data).find((item) => item.id === event.targetId)
        : data.links[event.linkIndex ?? -1];
    } else if (event.targetId) {
      // Contact pages: extra links and social profiles.
      const data = parseContactData(page.data);
      target = data ? contactTargets(data).find((item) => item.id === event.targetId) : undefined;
    }
    if (!target) return;
    targetUrl = target.url;
    targetLabel = target.label;
  } else if (event.action === SHARE_LABEL && event.channel) {
    // Any page can be shared; the channel rides in target_url ("share:copy").
    targetLabel = SHARE_LABEL;
    targetUrl = `${SHARE_PREFIX}${event.channel}`;
  } else if (event.type === "action") {
    if (page.kind !== "contact") return;
    targetLabel = event.action;
  }

  try {
    const { getSession } = await import("@/lib/session.server");
    const session = await getSession();
    if (session?.libraryId === page.library_id) return;
  } catch {
    // no usable session: a visitor like any other
  }

  const geo = requestGeo(request);
  const agent = parseUserAgent(userAgent);
  const visitor = visitorHash(hashSecret(), now, event.creationId, ip, userAgent);

  await sql`
    insert into page_events (
      creation_id, type, source, target_url, target_label,
      referrer_host, utm_source, utm_medium, utm_campaign,
      visitor, country, region, city, device, os, browser, entry
    ) values (
      ${event.creationId}, ${event.type}, ${event.source}, ${targetUrl}, ${targetLabel},
      ${event.referrerHost}, ${event.utmSource}, ${event.utmMedium}, ${event.utmCampaign},
      ${visitor}, ${geo.country}, ${geo.region}, ${geo.city},
      ${agent.device}, ${agent.os}, ${agent.browser}, ${event.entry}
    )
  `;

  // Now and then, drop events past the retention window.
  if (Math.random() < 0.002) {
    await sql`
      delete from page_events where created_at < ${new Date(now - RETENTION_MS).toISOString()}::timestamptz
    `;
  }
}
