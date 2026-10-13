import { createFileRoute } from "@tanstack/react-router";

const BODY_MAX = 2048;

/**
 * Analytics beacons from public pages (see use-page-tracking.ts). Always 204,
 * whatever happened, so the endpoint can't be used to probe which pages exist,
 * and a failure here can never break a page.
 */
async function receive(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length <= BODY_MAX) {
      const { recordEvent } = await import("@/lib/analytics.server");
      await recordEvent(request, JSON.parse(text));
    }
  } catch {
    // malformed body or a database hiccup: drop the event
  }
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/e")({
  server: {
    handlers: {
      POST: async ({ request }) => receive(request),
    },
  },
});
