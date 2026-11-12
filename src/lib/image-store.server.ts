/**
 * Image bytes live in R2 under `img/<id>`; Postgres keeps one row per image
 * (`images`, migration 0018), which is what says an image exists. `/i/<id>`
 * URLs don't depend on any of this.
 */

/** The part of Cloudflare's R2 bucket the app uses. */
export type ImageBucket = {
  put(
    key: string,
    value: Uint8Array,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(keys: string | string[]): Promise<void>;
};

/** R2 removes at most this many keys per call. */
const DELETE_BATCH = 1000;

export function imageKey(id: string): string {
  return `img/${id}`;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function imageStore(bucket: ImageBucket) {
  return {
    /** Store the bytes. Returns what the `images` row records about them. */
    async put(id: string, bytes: Uint8Array, mime: string) {
      await bucket.put(imageKey(id), bytes, { httpMetadata: { contentType: mime } });
      return { sizeBytes: bytes.length, sha256: await sha256Hex(bytes) };
    },

    async get(id: string): Promise<Uint8Array | null> {
      const object = await bucket.get(imageKey(id));
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    },

    /**
     * Remove objects whose rows are gone. Never throws: the row decides whether
     * an image exists, so a leftover object is only wasted storage, and must not
     * fail the save or delete that got here.
     */
    async remove(ids: string[]): Promise<void> {
      for (let start = 0; start < ids.length; start += DELETE_BATCH) {
        try {
          await bucket.delete(ids.slice(start, start + DELETE_BATCH).map(imageKey));
        } catch (error) {
          console.error("[images] couldn't remove objects from R2", error);
        }
      }
    },
  };
}

/** The store for this Worker's `IMAGES` bucket. */
export async function images() {
  const { env } = await import("cloudflare:workers");
  return imageStore(env.IMAGES);
}
