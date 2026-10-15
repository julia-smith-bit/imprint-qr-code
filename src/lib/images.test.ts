import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeImageDataUrl, sniffImageMime, stripImageMetadata } from "./images.ts";

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const bytes = (...parts: (number | number[])[]) => Uint8Array.from(parts.flat());
const contains = (haystack: Uint8Array, needle: string) =>
  Buffer.from(haystack).includes(Buffer.from(needle, "latin1"));

function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

describe("stripImageMetadata: JPEG", () => {
  const jfif = segment(0xe0, ascii("JFIF\0\x01\x01\0\0\x01\0\x01\0\0"));
  const exif = segment(0xe1, ascii("Exif\0\0GPS 43.65N 79.38W"));
  const comment = segment(0xfe, ascii("shot by Ada"));
  const quant = segment(0xdb, [0, ...new Array(64).fill(1)]);
  const scan = [...segment(0xda, [1, 1, 0, 0, 0x3f, 0]), 0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9];
  const jpeg = bytes(0xff, 0xd8, jfif, exif, comment, quant, scan);

  it("drops Exif and comments, keeps everything a decoder needs", () => {
    const out = stripImageMetadata(jpeg, "image/jpeg");
    assert.equal(contains(out, "GPS"), false);
    assert.equal(contains(out, "shot by Ada"), false);
    assert.equal(contains(out, "JFIF"), true);
    assert.deepEqual(Array.from(out.subarray(out.length - scan.length)), scan);
    assert.equal(out.length, jpeg.length - exif.length - comment.length);
    assert.equal(sniffImageMime(out), "image/jpeg");
  });

  it("returns an image it can't parse unchanged", () => {
    const broken = bytes(0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2, 3);
    assert.equal(stripImageMetadata(broken, "image/jpeg"), broken);
  });
});

describe("stripImageMetadata: PNG", () => {
  function chunk(type: string, data: number[]): number[] {
    const n = data.length;
    return [
      n >>> 24,
      (n >> 16) & 0xff,
      (n >> 8) & 0xff,
      n & 0xff,
      ...ascii(type),
      ...data,
      0,
      0,
      0,
      0,
    ];
  }
  const png = bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk("IHDR", new Array(13).fill(0)),
    chunk("tEXt", ascii("Author\0Ada Lovelace")),
    chunk("eXIf", ascii("GPS")),
    chunk("IDAT", [1, 2, 3, 4]),
    chunk("IEND", []),
  );

  it("drops text and Exif chunks", () => {
    const out = stripImageMetadata(png, "image/png");
    assert.equal(contains(out, "Ada Lovelace"), false);
    assert.equal(contains(out, "eXIf"), false);
    assert.equal(contains(out, "IDAT"), true);
    assert.equal(contains(out, "IEND"), true);
  });
});

describe("stripImageMetadata: WebP", () => {
  function chunk(type: string, data: number[]): number[] {
    const n = data.length;
    const padded = n % 2 ? [...data, 0] : data;
    return [...ascii(type), n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24, ...padded];
  }
  const vp8x = chunk("VP8X", [0x0c, 0, 0, 0, 1, 0, 0, 1, 0, 0]);
  const image = chunk("VP8 ", [9, 8, 7, 6]);
  const exif = chunk("EXIF", ascii("GPS 43.65N"));
  const xmp = chunk("XMP ", ascii("<x:creator>Ada</x:creator>"));
  const body = [...ascii("WEBP"), ...vp8x, ...image, ...exif, ...xmp];
  const size = body.length;
  const webp = bytes(
    ascii("RIFF"),
    [size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, size >>> 24],
    body,
  );

  it("drops EXIF and XMP, clears their flags and fixes the RIFF size", () => {
    const out = stripImageMetadata(webp, "image/webp");
    assert.equal(contains(out, "GPS"), false);
    assert.equal(contains(out, "creator"), false);
    assert.equal(contains(out, "VP8 "), true);
    const riffSize = out[4]! + (out[5]! << 8) + (out[6]! << 16) + (out[7]! << 24);
    assert.equal(riffSize, out.length - 8);
    assert.equal(out[20]! & 0x0c, 0);
    assert.equal(sniffImageMime(out), "image/webp");
  });
});

describe("decodeImageDataUrl", () => {
  it("strips metadata from uploads", () => {
    const jpeg = bytes(
      0xff,
      0xd8,
      segment(0xe1, ascii("Exif\0\0GPS")),
      segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
      0x12,
      0xff,
      0xd9,
    );
    const decoded = decodeImageDataUrl(
      `data:image/jpeg;base64,${Buffer.from(jpeg).toString("base64")}`,
    );
    assert.ok(decoded);
    assert.equal(decoded.mime, "image/jpeg");
    assert.equal(contains(decoded.bytes, "GPS"), false);
  });

  it("still refuses things that aren't images", () => {
    assert.equal(decodeImageDataUrl("data:image/png;base64,PHN2Zz48L3N2Zz4="), null);
  });
});
