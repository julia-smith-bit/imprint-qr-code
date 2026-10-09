import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeImageDataUrl, sniffImageMime } from "./images.ts";
import { extractPreviewImage, isBlockedAddress } from "./link-preview.ts";

describe("extractPreviewImage", () => {
  it("prefers og:image and resolves relative URLs", () => {
    const html = `<head>
      <meta name="twitter:image" content="https://cdn.example/tw.png">
      <meta content="/covers/spring.jpg?a=1&amp;b=2" property="og:image">
    </head>`;
    assert.equal(
      extractPreviewImage(html, "https://shop.example/catalog/"),
      "https://shop.example/covers/spring.jpg?a=1&b=2",
    );
  });

  it("falls back to twitter:image and link rel=image_src", () => {
    assert.equal(
      extractPreviewImage(`<meta name='twitter:image' content='//cdn.example/t.png'>`, "https://a.example"),
      "https://cdn.example/t.png",
    );
    assert.equal(
      extractPreviewImage(`<link rel="image_src" href="cover.webp">`, "https://a.example/x/"),
      "https://a.example/x/cover.webp",
    );
  });

  it("ignores non-http images and pages without one", () => {
    assert.equal(
      extractPreviewImage(`<meta property="og:image" content="javascript:alert(1)">`, "https://a.example"),
      null,
    );
    assert.equal(extractPreviewImage("<title>Hi</title>", "https://a.example"), null);
  });
});

describe("isBlockedAddress", () => {
  it("blocks internal and special addresses", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.9",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "::ffff:127.0.0.1",
      "64:ff9b::a00:1",
      "not-an-ip",
    ]) {
      assert.equal(isBlockedAddress(ip), true, ip);
    }
  });

  it("allows public addresses", () => {
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:2800:220:1:248:1893:25c8:1946"]) {
      assert.equal(isBlockedAddress(ip), false, ip);
    }
  });
});

describe("stored images", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

  it("sniff raster types from magic bytes only", () => {
    assert.equal(sniffImageMime(png), "image/png");
    assert.equal(sniffImageMime(new TextEncoder().encode("<svg xmlns=")), null);
    assert.equal(sniffImageMime(new TextEncoder().encode("<html>")), null);
  });

  it("decode data URLs only when the bytes match", () => {
    const ok = `data:image/png;base64,${Buffer.from(png).toString("base64")}`;
    assert.equal(decodeImageDataUrl(ok)?.mime, "image/png");
    const svg = `data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`;
    assert.equal(decodeImageDataUrl(svg), null);
    const lying = `data:image/png;base64,${Buffer.from("<svg/>").toString("base64")}`;
    assert.equal(decodeImageDataUrl(lying), null);
  });
});
