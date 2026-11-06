/**
 * The parts of the Workers runtime the app uses. Hand-written instead of
 * `wrangler types`, whose global types clash with the DOM types the studio needs.
 */
declare module "cloudflare:workers" {
  export const env: {
    HYPERDRIVE: { connectionString: string };
    IMAGES: import("@/lib/image-store.server").ImageBucket;
  };
}

/** Workers' edge cache (the Cache API plus the default cache). */
interface CacheStorage {
  readonly default: Cache;
}
