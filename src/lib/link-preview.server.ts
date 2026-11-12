import { isIP } from "node:net";
import { sniffImageMime, type ImageMime } from "./images.ts";
import { extractPreviewImage, isBlockedAddress } from "./link-preview.ts";

const HTML_MAX = 512_000;
/** Fetched covers are stored as-is (no server-side resize), so allow more. */
export const AUTO_IMAGE_MAX = 1_500_000;
const REDIRECTS_MAX = 3;
const USER_AGENT =
  "Mozilla/5.0 (compatible; IdenticuzPreview/1.0; +https://identicuz.com)";

type Fetched = {
  url: string;
  contentType: string;
  body: Uint8Array;
  truncated: boolean;
};

/**
 * One GET, redirects not followed so each hop gets rechecked. Stops reading at
 * `limit`: enough for <head> parsing, and images over the cap are rejected.
 */
async function requestOnce(
  target: URL,
  accept: string,
  limit: number,
  signal: AbortSignal,
): Promise<{
  status: number;
  location?: string;
  contentType: string;
  body: Uint8Array;
  truncated: boolean;
}> {
  const res = await fetch(target, {
    method: "GET",
    redirect: "manual",
    headers: { "user-agent": USER_AGENT, accept },
    signal,
  });
  const status = res.status;
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  const location = res.headers.get("location");
  if (status >= 300 && status < 400 && location) {
    await res.body?.cancel();
    return { status, location, contentType, body: new Uint8Array(), truncated: false };
  }

  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      chunks.push(value.subarray(0, limit - size));
      size = limit;
      truncated = true;
      await reader.cancel();
      break;
    }
    chunks.push(value);
    size += value.length;
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return { status, contentType, body, truncated };
}

function allowedUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // A name that resolves to a private address needs no check here: a Worker
    // has no private network to reach. An address written out gets refused.
    if (isIP(host) && isBlockedAddress(host)) return null;
    if (host === "localhost" || host.endsWith(".localhost")) return null;
    return url;
  } catch {
    return null;
  }
}

async function fetchGuarded(
  start: string,
  accept: string,
  limit: number,
  signal: AbortSignal,
): Promise<Fetched | null> {
  let current = allowedUrl(start);
  for (let hop = 0; current && hop <= REDIRECTS_MAX; hop += 1) {
    const res = await requestOnce(current, accept, limit, signal);
    if (res.location) {
      current = allowedUrl(new URL(res.location, current).toString());
      continue;
    }
    if (res.status < 200 || res.status >= 300) return null;
    return {
      url: current.toString(),
      contentType: res.contentType,
      body: res.body,
      truncated: res.truncated,
    };
  }
  return null;
}

/**
 * The automatic cover for a link: the page's og:image / twitter:image, or the
 * link itself when it points straight at an image. PDFs and pages without a
 * preview return null (the studio then suggests uploading the first page).
 */
export async function fetchLinkPreview(
  pageUrl: string,
  timeoutMs = 4000,
): Promise<{ bytes: Uint8Array; mime: ImageMime } | null> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const page = await fetchGuarded(
      pageUrl,
      "text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5",
      HTML_MAX,
      signal,
    );
    if (!page) return null;
    let image: Fetched | null = null;
    if (page.contentType.startsWith("image/")) {
      image = page.truncated
        ? await fetchGuarded(page.url, "image/*", AUTO_IMAGE_MAX, signal)
        : page;
    } else if (page.contentType.includes("html")) {
      const html = new TextDecoder().decode(page.body);
      const imageUrl = extractPreviewImage(html, page.url);
      if (!imageUrl) return null;
      image = await fetchGuarded(imageUrl, "image/*", AUTO_IMAGE_MAX, signal);
    }
    // A cut-off download would still pass the magic-byte check, so drop it.
    if (!image || image.truncated || image.body.length === 0) return null;
    const imageBytes = image.body;
    const mime = sniffImageMime(imageBytes);
    return mime ? { bytes: imageBytes, mime } : null;
  } catch {
    return null;
  }
}
