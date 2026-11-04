export const DOWNLOAD_WINDOW_MS = 60_000;
export const DOWNLOAD_MAX = 30;
/**
 * Saves per minute from one network. Saving is manual now; this stays roomy
 * for one release while tabs opened before it still autosave, then can drop to 30.
 */
export const HUB_SAVE_MAX = 90;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Account limits, counted in the database (see `allowRequestDb`) so every
 * function instance shares them. Passcodes carry 80 bits, so unlock limits
 * only stop noisy scripts; account limits stop bulk username squatting.
 */
export const DB_LIMITS = {
  unlock: { max: 10, windowMs: MINUTE_MS },
  unlockDaily: { max: 50, windowMs: DAY_MS },
  createAccount: { max: 10, windowMs: HOUR_MS },
  checkUsername: { max: 60, windowMs: MINUTE_MS },
  claimUsername: { max: 10, windowMs: HOUR_MS },
  rotatePasscode: { max: 5, windowMs: HOUR_MS },
  /** Passcode re-entry before a sensitive action, per library. */
  stepUp: { max: 10, windowMs: HOUR_MS },
  /** Recovery attempts: per network, and per username (so one name can't be hammered). */
  recover: { max: 10, windowMs: HOUR_MS },
  recoverPerUser: { max: 5, windowMs: DAY_MS },
  /** Confirmation codes sent, per library; tries are capped per code as well. */
  emailCode: { max: 5, windowMs: HOUR_MS },
  emailVerify: { max: 20, windowMs: HOUR_MS },
  /** Company name requests (plans/protected-names.md): opened per library, DNS checks per library. */
  orgClaim: { max: 3, windowMs: DAY_MS },
  orgClaimDns: { max: 30, windowMs: HOUR_MS },
  /**
   * Page saves, per library. Saving is a press of Save now, but studio tabs
   * opened before that still autosave (up to ~85 a minute while typing), so
   * this matches HUB_SAVE_MAX for one release, then can drop to 20 (and the
   * daily cap to 500).
   */
  save: { max: HUB_SAVE_MAX, windowMs: MINUTE_MS },
  /** Find again: looking up a link's cover on request, per library. */
  coverFind: { max: 5, windowMs: 5 * MINUTE_MS },
  saveDaily: { max: 1000, windowMs: DAY_MS },
} as const;

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

function prune(now: number) {
  if (buckets.size < 2000) return;
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
  if (buckets.size > 4000) buckets.clear();
}

export function resetRateLimit() {
  buckets.clear();
}

export function allowRequest(
  key: string,
  now = Date.now(),
  max = DOWNLOAD_MAX,
): { ok: true } | { ok: false; retryAfterSec: number } {
  prune(now);
  const id = key.slice(0, 128) || "anon";
  const current = buckets.get(id);
  if (!current || now >= current.resetAt) {
    buckets.set(id, { count: 1, resetAt: now + DOWNLOAD_WINDOW_MS });
    return { ok: true };
  }
  if (current.count >= max) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }
  current.count += 1;
  return { ok: true };
}

/**
 * Who is asking, for rate limits. Netlify sets `x-nf-client-connection-ip`
 * itself, so prefer it: the first `x-forwarded-for` entry is whatever the
 * client chose to send, which would let a script dodge every limit.
 */
export function clientKey(request: Request): string {
  const netlify = request.headers.get("x-nf-client-connection-ip")?.trim();
  if (netlify) return netlify;
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

/** The tagged-template query surface of `@/lib/db` (kept local for tests). */
type SqlTag = <T = Record<string, unknown>>(
  strings: TemplateStringsArray,
  ...values: unknown[]
) => Promise<T[]>;

/**
 * Fixed-window limit stored in `rate_limits`, atomic under concurrency: one
 * upsert either opens a fresh window or bumps the count, then returns it.
 */
export async function allowRequestDb(
  sql: SqlTag,
  key: string,
  limit: { max: number; windowMs: number },
  now = Date.now(),
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const id = key.slice(0, 160) || "anon";
  const stale = now - limit.windowMs;
  const rows = await sql<{ count: number | bigint; window_start: number | bigint }>`
    insert into rate_limits (key, window_start, count)
    values (${id}, ${now}::bigint, 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start <= ${stale}::bigint
        then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start <= ${stale}::bigint
        then ${now}::bigint else rate_limits.window_start end
    returning count, window_start
  `;
  // Now and then, drop windows that ended over a day ago.
  if (Math.random() < 0.02) {
    await sql`delete from rate_limits where window_start < ${now - DAY_MS * 2}::bigint`;
  }
  const row = rows[0];
  if (!row || Number(row.count) <= limit.max) return { ok: true };
  const resetAt = Number(row.window_start) + limit.windowMs;
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
}
