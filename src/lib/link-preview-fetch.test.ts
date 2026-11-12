import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { AUTO_IMAGE_MAX, fetchLinkPreview } from "./link-preview.server.ts";

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0);

type Reply = { status?: number; type?: string; location?: string; body?: BodyInit | null };

/** Answers from a table of URL to reply, and records what was asked for. */
function stubFetch(replies: Record<string, Reply>) {
  const asked: { url: string; redirect?: string }[] = [];
  mock.method(globalThis, "fetch", async (input: URL | string, init?: RequestInit) => {
    const url = input.toString();
    asked.push({ url, redirect: init?.redirect });
    const reply = replies[url];
    if (!reply) return new Response(null, { status: 404 });
    const headers = new Headers();
    if (reply.type) headers.set("content-type", reply.type);
    if (reply.location) headers.set("location", reply.location);
    return new Response(reply.body ?? null, { status: reply.status ?? 200, headers });
  });
  return asked;
}

const page = (image: string): Reply => ({
  type: "text/html",
  body: `<head><meta property="og:image" content="${image}"></head>`,
});

afterEach(() => mock.restoreAll());

describe("fetchLinkPreview", () => {
  it("finds a page's preview image", async () => {
    const asked = stubFetch({
      "https://shop.example/": page("https://cdn.example/cover.png"),
      "https://cdn.example/cover.png": { type: "image/png", body: PNG },
    });
    const preview = await fetchLinkPreview("https://shop.example/");
    assert.equal(preview?.mime, "image/png");
    assert.deepEqual(preview?.bytes, PNG);
    // Redirects are followed by hand, so each hop gets rechecked.
    assert.ok(asked.every((request) => request.redirect === "manual"));
  });

  it("takes a link that points straight at an image", async () => {
    stubFetch({ "https://cdn.example/a.png": { type: "image/png", body: PNG } });
    assert.equal((await fetchLinkPreview("https://cdn.example/a.png"))?.mime, "image/png");
  });

  it("follows a redirect", async () => {
    stubFetch({
      "https://short.example/x": { status: 302, location: "https://cdn.example/a.png" },
      "https://cdn.example/a.png": { type: "image/png", body: PNG },
    });
    assert.equal((await fetchLinkPreview("https://short.example/x"))?.mime, "image/png");
  });

  it("refuses a redirect to a private address", async () => {
    const asked = stubFetch({
      "https://evil.example/": { status: 302, location: "http://169.254.169.254/latest/meta-data/" },
    });
    assert.equal(await fetchLinkPreview("https://evil.example/"), null);
    assert.equal(asked.length, 1);
  });

  it("refuses private addresses and localhost without asking", async () => {
    const asked = stubFetch({});
    for (const url of ["http://127.0.0.1/", "http://10.0.0.1/a", "http://localhost/", "http://[::1]/"]) {
      assert.equal(await fetchLinkPreview(url), null, url);
    }
    assert.equal(asked.length, 0);
  });

  it("gives up on an endless redirect chain", async () => {
    const replies: Record<string, Reply> = {};
    for (let hop = 0; hop < 8; hop += 1) {
      replies[`https://a.example/${hop}`] = { status: 301, location: `https://a.example/${hop + 1}` };
    }
    const asked = stubFetch(replies);
    assert.equal(await fetchLinkPreview("https://a.example/0"), null);
    assert.ok(asked.length <= 4);
  });

  it("drops an image over the cap rather than storing part of it", async () => {
    const huge = new Uint8Array(AUTO_IMAGE_MAX + 1);
    huge.set(PNG);
    stubFetch({
      "https://shop.example/": page("https://cdn.example/huge.png"),
      "https://cdn.example/huge.png": { type: "image/png", body: huge },
    });
    assert.equal(await fetchLinkPreview("https://shop.example/"), null);
  });

  it("returns nothing for a page with no preview, an error, or a failed request", async () => {
    stubFetch({
      "https://plain.example/": { type: "text/html", body: "<p>hello</p>" },
      "https://gone.example/": { status: 500, type: "text/html", body: "oops" },
    });
    assert.equal(await fetchLinkPreview("https://plain.example/"), null);
    assert.equal(await fetchLinkPreview("https://gone.example/"), null);
    mock.restoreAll();
    mock.method(globalThis, "fetch", async () => {
      throw new Error("network down");
    });
    assert.equal(await fetchLinkPreview("https://shop.example/"), null);
  });
});
