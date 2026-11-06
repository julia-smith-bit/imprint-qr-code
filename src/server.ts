import handler from "@tanstack/react-start/server-entry";
import { withDbScope } from "@/lib/db";
import { hostConfig, routeHost } from "@/lib/hosts";

type Env = {
  IMPRINT_APP_ENV?: string;
  IMPRINT_PUBLIC_SITE_URL?: string;
  IMPRINT_STUDIO_URL?: string;
};

type Context = { waitUntil(promise: Promise<unknown>): void };

/**
 * The Worker's entry. Before the app runs: send a request on the wrong host to
 * the right one. Around it: one database connection for the request, and
 * `noindex` wherever search engines shouldn't look.
 */
export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const url = new URL(request.url);
    const decision = routeHost({
      host: url.host,
      path: url.pathname,
      search: url.search,
      method: request.method,
      config: hostConfig(env.IMPRINT_PUBLIC_SITE_URL, env.IMPRINT_STUDIO_URL),
    });
    if (decision.kind === "redirect") {
      return new Response(null, {
        status: decision.status,
        headers: { location: decision.location, "cache-control": "no-store" },
      });
    }

    const response = await withDbScope(
      async () => handler.fetch(request),
      (done) => ctx.waitUntil(done),
    );
    if (!decision.noindex && env.IMPRINT_APP_ENV === "production") return response;

    const hidden = new Response(response.body, response);
    hidden.headers.set("x-robots-tag", "noindex");
    return hidden;
  },
};
