import { createFileRoute } from "@tanstack/react-router";
import { isImageId, sniffImageMime } from "@/lib/images";

/**
 * Stored logos and link covers. Ids are random and an image is never edited
 * in place (a replacement gets a new id), so responses cache forever.
 */
async function serveImage(id: string): Promise<Response> {
  if (!isImageId(id)) return new Response("Not found", { status: 404 });
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ bytes: Uint8Array }>`
    select bytes from images where id = ${id}
  `;
  const bytes = rows[0]?.bytes;
  // Re-sniff on the way out: the stored MIME is never trusted on its own.
  const mime = bytes ? sniffImageMime(bytes) : null;
  if (!bytes || !mime) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

export const Route = createFileRoute("/i/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => serveImage(params.id),
    },
  },
});
