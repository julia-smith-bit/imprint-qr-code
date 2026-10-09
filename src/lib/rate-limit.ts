export const DOWNLOAD_WINDOW_MS = 60_000;
export const DOWNLOAD_MAX = 30;
/** Link pages autosave while typing, so they get more headroom. */
export const HUB_SAVE_MAX = 90;
/** Passcode attempts; codes carry 80 bits, this just stops noisy scripts. */
export const UNLOCK_MAX = 10;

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

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}
