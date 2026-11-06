import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { imageKey, imageStore, type ImageBucket } from "./image-store.server.ts";

function fakeBucket() {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  const deleteCalls: string[][] = [];
  const bucket: ImageBucket = {
    async put(key, value, options) {
      objects.set(key, { bytes: value, contentType: options?.httpMetadata?.contentType });
    },
    async get(key) {
      const object = objects.get(key);
      if (!object) return null;
      return { arrayBuffer: async () => object.bytes.slice().buffer as ArrayBuffer };
    },
    async delete(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      deleteCalls.push(list);
      for (const key of list) objects.delete(key);
    },
  };
  return { bucket, objects, deleteCalls };
}

describe("imageStore", () => {
  it("stores under img/<id> and reports size and hash", async () => {
    const { bucket, objects } = fakeBucket();
    const bytes = new TextEncoder().encode("abc");
    const saved = await imageStore(bucket).put("id1", bytes, "image/png");
    assert.equal(saved.sizeBytes, 3);
    assert.equal(saved.sha256, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assert.equal(objects.get("img/id1")?.contentType, "image/png");
    assert.equal(imageKey("id1"), "img/id1");
  });

  it("reads back what it stored, and null for what it doesn't have", async () => {
    const { bucket } = fakeBucket();
    const store = imageStore(bucket);
    await store.put("id1", Uint8Array.of(1, 2, 3), "image/png");
    assert.deepEqual(await store.get("id1"), Uint8Array.of(1, 2, 3));
    assert.equal(await store.get("nope"), null);
  });

  it("removes in batches R2 accepts", async () => {
    const { bucket, deleteCalls } = fakeBucket();
    const ids = Array.from({ length: 2500 }, (_, index) => `id${index}`);
    await imageStore(bucket).remove(ids);
    assert.deepEqual(deleteCalls.map((call) => call.length), [1000, 1000, 500]);
    assert.equal(deleteCalls[0]![0], "img/id0");
  });

  it("does nothing for no ids", async () => {
    const { bucket, deleteCalls } = fakeBucket();
    await imageStore(bucket).remove([]);
    assert.equal(deleteCalls.length, 0);
  });

  it("doesn't fail the caller when R2 refuses a delete", async (t) => {
    t.mock.method(console, "error", () => undefined);
    const { bucket } = fakeBucket();
    bucket.delete = async () => {
      throw new Error("R2 is down");
    };
    await assert.doesNotReject(imageStore(bucket).remove(["id1"]));
  });
});
