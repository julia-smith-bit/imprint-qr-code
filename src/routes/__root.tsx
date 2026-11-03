import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Toaster } from "@/components/ui/toast";
import { AuthProvider } from "@/lib/auth/provider";
import appCss from "../styles.css?url";

const APP_NAME = "Identicuz";
const APP_DESCRIPTION =
  "Generate a QR code as you type — a Link Hub, a contact page, or any text — then download a PNG or SVG.";

/**
 * The Studio (/, My creations, account recovery) needs iOS / Safari 16.4 or
 * later. Older ones get a notice instead of a studio that doesn't work. The
 * check runs before the app, so it works even where the app can't load.
 * Public pages (/l, /c) stay open to every browser.
 */
const STUDIO_SUPPORT_CHECK = `(function(){try{new RegExp("(?<=a)b")}catch(e){var p=location.pathname;if(p.length>1&&p.slice(-1)==="/")p=p.slice(0,-1);if(p==="/"||p==="/library"||p==="/recover")document.documentElement.setAttribute("data-old-browser","")}})()`;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: APP_NAME },
      { name: "theme-color", content: "#f3efe8" },
      { name: "description", content: APP_DESCRIPTION },
      { property: "og:site_name", content: APP_NAME },
      { property: "og:title", content: APP_NAME },
      { property: "og:description", content: APP_DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      // Fonts are self-hosted through the stylesheet (styles.css).
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  component: () => (
    <html lang="en" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: STUDIO_SUPPORT_CHECK }} />
      </head>
      <body>
        <div className="browser-notice" role="alert">
          <p className="font-display text-3xl leading-tight tracking-display text-foreground">
            Oops, your iOS version is too old
          </p>
          <p className="text-muted-foreground">
            Please update your iPhone or iPad (Settings › General › Software Update) to start
            using the Studio.
          </p>
        </div>
        <AuthProvider>
          <Outlet />
        </AuthProvider>
        <Toaster />
        <Scripts />
      </body>
    </html>
  ),
});
