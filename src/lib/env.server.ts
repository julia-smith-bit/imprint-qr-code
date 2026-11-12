/**
 * Read a server environment variable. On Workers, nodejs_compat fills
 * process.env with the Worker's vars and secrets; locally they come from
 * `.dev.vars`. Blank counts as unset.
 */
export function readEnv(key: string): string | undefined {
  return typeof process !== "undefined" ? process.env[key]?.trim() || undefined : undefined;
}

/**
 * A deployed build, staging included: secure cookies, secrets required. Not
 * "the live site": IMPRINT_APP_ENV says which environment this is.
 */
export function isProduction(): boolean {
  return typeof process !== "undefined" && process.env.NODE_ENV === "production";
}
