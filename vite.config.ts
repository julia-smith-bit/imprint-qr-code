import type { Plugin } from "vite";
import { defineConfig } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
// @ts-expect-error JS plugin alongside the TS vite config
import { appEnvPlugin } from "./scripts/app-env-plugin.mjs";
// @ts-expect-error JS module alongside the TS vite config
import { copyStaticAssets } from "./scripts/static-assets.mjs";

/**
 * The emoji data and flags Identicuz serves itself (scripts/static-assets.mjs),
 * copied into `public/` whenever Vite starts: in dev and in every build,
 * however it's launched (npm, wrangler, a CI step), so no build ships without them.
 */
function staticAssetsPlugin(): Plugin {
  let copied = false;
  return {
    name: "identicuz:static-assets",
    config(userConfig, env) {
      // `config` runs before Vite reads `public/`, once per Vite run.
      if (copied || env.isPreview) return;
      copyStaticAssets(userConfig.root ?? process.cwd());
      copied = true;
    },
  };
}

// `0.0.0.0:8080` is the live-preview contract — don't change host/port.
// The dev server starts once `src/router.tsx` and `src/routes/` exist — see
// AGENTS.md § "First scaffold".
export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 8080,
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
  },
  resolve: { tsconfigPaths: true },
  // The landing page Worker shares identicuz.com and has its own /assets, so the
  // app's files need a path of their own to route (wrangler.jsonc).
  build: { assetsDir: "_app" },
  plugins: [
    // Which environment comes from CLOUDFLARE_ENV at build time (scripts/deploy.mjs).
    cloudflare({ viteEnvironment: { name: "ssr" } }),
    staticAssetsPlugin(),
    // Dev-only /__app-env, read by scripts/check-auth-invariant.mjs.
    appEnvPlugin(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
});
