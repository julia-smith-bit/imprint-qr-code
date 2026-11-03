import { createMiddleware, createStart } from "@tanstack/react-start";

/**
 * Security headers on every response Start renders (pages, server functions,
 * API routes). A route that sets its own Content-Security-Policy (the image
 * route's sandbox) keeps it.
 */
const securityHeaders = createMiddleware({ type: "request" }).server(async ({ next }) => {
  const result = await next();
  const headers = result.response.headers;
  try {
    if (!headers.has("content-security-policy")) {
      // No framing (clickjacking on the passcode screens), no plugins, no
      // <base> hijacking, and forms only post back to Identicuz.
      headers.set(
        "content-security-policy",
        "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
      );
    }
    headers.set("x-frame-options", "DENY");
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
    headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
    if (process.env.NODE_ENV === "production") {
      headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
    }
  } catch {
    // Some responses (e.g. Response.redirect) have immutable headers.
  }
  return result;
});

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeaders],
}));
