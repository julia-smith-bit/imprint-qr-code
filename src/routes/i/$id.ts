import { createFileRoute } from "@tanstack/react-router";
import { isImageId, sniffImageMime } from "@/lib/images";

/**
 * Stored logos and link covers. Ids are random and an image is never edited in
 * place (a replacement gets a new id). A hit in Cloudflare's edge cache touches
 * neither Postgres nor R2. Cached for a day, not forever, so a deleted image
 * can't outlive its page by more than that.
 */
async function serveImage(id: string, request: Request): Promise<Response> {
  if (!isImageId(id)) return new Response("Not found", { status: 404 });
  const notFound = () =>
    new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });

  // Per host: the policy below makes an image same-origin only.
  const cacheKey = new Request(`${new URL(request.url).origin}/i/${id}`);
  const cached = await caches.default.match(cacheKey);
  if (cached) return new Response(cached.body, cached);

  const { getSql } = await import("@/lib/db");
  const { servableImage } = await import("@/lib/public-creation");
  const sql = await getSql();
  // The row says whether the image exists (its bytes alone don't), and its
  // account's state whether it may be shown: not while deleting or suspended.
  if (!(await servableImage(sql, id))) return notFound();
  const { images } = await import("@/lib/image-store.server");
  const bytes = await (await images()).get(id);
  // Re-sniff on the way out: the stored MIME is never trusted on its own.
  const mime = bytes ? sniffImageMime(bytes) : null;
  if (!bytes || !mime) return notFound();

  const response = new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Cache-Control": "public, max-age=86400",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
  await caches.default.put(cacheKey, response.clone());
  return response;
}

export const Route = createFileRoute("/i/$id")({
  server: {
    handlers: {
      GET: async ({ params, request }) => serveImage(params.id, request),
    },
  },
});
