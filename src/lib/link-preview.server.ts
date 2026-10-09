import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { sniffImageMime, type ImageMime } from "@/lib/images";
import { extractPreviewImage, isBlockedAddress } from "@/lib/link-preview";

const HTML_MAX = 512_000;
/** Fetched covers are stored as-is (no server-side resize), so allow more. */
export const AUTO_IMAGE_MAX = 1_500_000;
const REDIRECTS_MAX = 3;
const USER_AGENT =
  "Mozilla/5.0 (compatible; ImprintPreview/1.0; +https://imprint-qr.netlify.app)";

type Fetched = {
  url: string;
  contentType: string;
  body: Uint8Array;
  truncated: boolean;
};

/**
 * DNS lookup that refuses private/internal targets. It runs inside the socket
 * connect, so the address checked is the address used (no rebinding gap).
 */
function guardedLookup(
  hostname: string,
  options: { all?: boolean },
  callback: (
    err: NodeJS.ErrnoException | null,
    address: string | LookupAddress[],
    family?: number,
  ) => void,
) {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, "", 4);
    const list = addresses as LookupAddress[];
    if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
      const blocked = new Error("Blocked address") as NodeJS.ErrnoException;
      blocked.code = "EBLOCKED";
      return callback(blocked, "", 4);
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0]!.address, list[0]!.family);
  });
}

function requestOnce(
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
  return new Promise((resolve, reject) => {
    const client = target.protocol === "https:" ? https : http;
    const req = client.request(
      target,
      {
        method: "GET",
        headers: { "user-agent": USER_AGENT, accept, "accept-encoding": "identity" },
        lookup: guardedLookup as never,
        signal,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const contentType = String(res.headers["content-type"] ?? "").toLowerCase();
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          resolve({
            status,
            location: res.headers.location,
            contentType,
            body: new Uint8Array(),
            truncated: false,
          });
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) {
            // Enough for <head> parsing; images over the cap are rejected.
            chunks.push(chunk.subarray(0, Math.max(0, limit - (size - chunk.length))));
            res.destroy();
            resolve({
              status,
              contentType,
              body: Uint8Array.from(Buffer.concat(chunks)),
              truncated: true,
            });
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () =>
          resolve({
            status,
            contentType,
            body: Uint8Array.from(Buffer.concat(chunks)),
            truncated: false,
          }),
        );
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.end();
  });
}

function allowedUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    // IP literals skip DNS, so the guarded lookup never sees them.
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
