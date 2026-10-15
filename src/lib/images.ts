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

/** Where a stored image is served (src/routes/i/$id.ts). */
export function imageSrc(id: string): string {
  return `/i/${id}`;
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

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * JPEG without its APP1 (Exif and XMP: camera, time, GPS location), APP13
 * (IPTC: names, captions) and comment segments. Everything from the start of
 * scan on is copied as is. Null when the segment structure doesn't parse.
 */
function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    let j = i + 1;
    while (b[j] === 0xff && j < b.length - 1) j += 1; // fill bytes
    const marker = b[j];
    if (marker === undefined) return null;
    if (marker === 0xd9 || marker === 0xda) {
      parts.push(b.subarray(i));
      return concat(parts);
    }
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, j + 1));
      i = j + 1;
      continue;
    }
    if (j + 2 >= b.length) return null;
    const length = (b[j + 1]! << 8) | b[j + 2]!;
    const end = j + 1 + length;
    if (length < 2 || end > b.length) return null;
    const personal = marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!personal) parts.push(b.subarray(i, end));
    i = end;
  }
  return null;
}

const PNG_TEXT_CHUNKS = new Set(["tEXt", "zTXt", "iTXt", "eXIf", "tIME"]);

function fourcc(b: Uint8Array, at: number): string {
  return String.fromCharCode(b[at]!, b[at + 1]!, b[at + 2]!, b[at + 3]!);
}

/** PNG without text, Exif and timestamp chunks. */
function stripPng(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const length = ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
    const end = i + 12 + length;
    if (end > b.length) return null;
    const type = fourcc(b, i + 4);
    if (!PNG_TEXT_CHUNKS.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(parts);
  }
  return null;
}

/** WebP without its EXIF and XMP chunks (and their flags in VP8X). */
function stripWebp(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = fourcc(b, i);
    const size = b[i + 4]! + (b[i + 5]! << 8) + (b[i + 6]! << 16) + ((b[i + 7]! << 24) >>> 0);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) return null;
    if (type === "VP8X") {
      const chunk = b.slice(i, Math.min(end, b.length));
      chunk[8] = chunk[8]! & ~0x0c; // clear the EXIF (0x08) and XMP (0x04) flags
      parts.push(chunk);
    } else if (type !== "EXIF" && type !== "XMP ") {
      parts.push(b.subarray(i, Math.min(end, b.length)));
    }
    i = end;
  }
  const body = concat(parts);
  const header = b.slice(0, 12);
  const riffSize = body.length + 4;
  header[4] = riffSize & 0xff;
  header[5] = (riffSize >> 8) & 0xff;
  header[6] = (riffSize >> 16) & 0xff;
  header[7] = (riffSize >>> 24) & 0xff;
  return concat([header, body]);
}

/**
 * The image without metadata that can identify or locate a person (GPS,
 * camera serials, names, captions). The studio's canvas re-encode already
 * drops it; this covers uploads that didn't come through the studio. An
 * image whose structure doesn't parse is returned unchanged.
 */
export function stripImageMetadata(bytes: Uint8Array, mime: ImageMime): Uint8Array {
  const stripped =
    mime === "image/jpeg"
      ? stripJpeg(bytes)
      : mime === "image/png"
        ? stripPng(bytes)
        : mime === "image/webp"
          ? stripWebp(bytes)
          : null;
  return stripped && sniffImageMime(stripped) === mime ? stripped : bytes;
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
  return mime ? { bytes: stripImageMetadata(bytes, mime), mime } : null;
}
