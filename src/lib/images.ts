/**
 * Stored images (logos, link covers) are raster only. The type comes from the
 * file's magic bytes, never from a client-supplied MIME, so an SVG or HTML
 * payload can't be served back as an image.
 */
export const IMAGE_BYTES_MAX = 600_000;
export const IMAGE_ID_LENGTH = 20;
const IMAGE_ID = /^[a-z0-9]{20}$/;

export type ImageMime = "image/png" | "image/jpeg" | "image/webp" | "image/gif";

export function isImageId(value: unknown): value is string {
  return typeof value === "string" && IMAGE_ID.test(value);
}

export function sniffImageMime(bytes: Uint8Array): ImageMime | null {
  const b = bytes;
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return "image/webp";
  }
  if (
    b.length >= 6 &&
    b[0] === 0x47 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) &&
    b[5] === 0x61
  ) {
    return "image/gif";
  }
  return null;
}

const DATA_URL = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

/** Decode an uploaded data URL; null unless it is a real raster image. */
export function decodeImageDataUrl(
  value: unknown,
): { bytes: Uint8Array; mime: ImageMime } | null {
  if (typeof value !== "string") return null;
  if (value.length > Math.ceil((IMAGE_BYTES_MAX * 4) / 3) + 40) return null;
  const match = DATA_URL.exec(value);
  if (!match?.[2]) return null;
  const bytes = Uint8Array.from(Buffer.from(match[2], "base64"));
  if (bytes.length === 0 || bytes.length > IMAGE_BYTES_MAX) return null;
  const mime = sniffImageMime(bytes);
  return mime ? { bytes, mime } : null;
}
