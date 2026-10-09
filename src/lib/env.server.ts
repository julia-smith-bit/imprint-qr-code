/**
 * Read a server environment variable. Netlify Functions expose platform values
 * (e.g. NETLIFY_DB_URL) on the `Netlify.env` runtime global; everything else
 * — local dev, builds, plain Node — uses process.env. Blank counts as unset.
 */
export function readEnv(key: string): string | undefined {
  const fromProcess =
    typeof process !== "undefined" ? process.env[key]?.trim() : undefined;
  if (fromProcess) return fromProcess;
  const netlifyEnv = (
    globalThis as {
      Netlify?: { env?: { get(name: string): string | undefined } };
    }
  ).Netlify?.env;
  return netlifyEnv?.get(key)?.trim() || undefined;
}

export function isProduction(): boolean {
  return (
    typeof process !== "undefined" && process.env.NODE_ENV === "production"
  );
}
