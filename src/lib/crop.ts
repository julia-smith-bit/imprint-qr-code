/**
 * The visible area of an image (a page photo, a logo, a cover, a portrait):
 * the part a creator picks, which every frame then shows whole. Where the
 * frame has a different shape, it shows more of the photo around the area;
 * where the photo runs out, the page draws a soft fill. Pure, so the studio's
 * editor, the public page and the tests agree.
 *
 * Everything is in shares of the image (0–1): x and w across its width, y
 * and h down its height. `ratio` is the image's width over its height.
 */

export type ImageCrop = { x: number; y: number; w: number; h: number };

/** A part of the image a frame shows; may reach past its edges (then filled). */
export type ImageView = { left: number; top: number; width: number; height: number };

/** The smallest area, as a share of each side. */
export const CROP_MIN = 0.05;
/** An image's width over its height, within what an upload can be. */
export const RATIO_MIN = 0.2;
export const RATIO_MAX = 8;

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** An image's width over its height as it's stored (3 decimals), or null when unreadable. */
export function measureRatio(width: number, height: number): number | null {
  return width > 0 && height > 0 ? round(width / height) : null;
}

/** A ratio measured in the studio, and the image it was measured from. */
export type MeasuredRatio = { src: string; ratio: number };

/**
 * An image's ratio: the stored one, else one measured from this very image.
 * A measurement of the photo it replaced never counts.
 */
export function ratioFor(
  src: string | null,
  stored: number | null | undefined,
  measured: MeasuredRatio | null,
): number | null {
  if (stored) return stored;
  return measured && src && measured.src === src ? measured.ratio : null;
}

/** A width-over-height ratio in the allowed range (3 decimals), or undefined. */
export function sanitizeRatio(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (value < RATIO_MIN || value > RATIO_MAX) return undefined;
  return round(value);
}

/** Untrusted input into an area inside the image, or undefined. */
export function sanitizeCrop(value: unknown): ImageCrop | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const parts = [raw.x, raw.y, raw.w, raw.h];
  if (!parts.every((part) => typeof part === "number" && Number.isFinite(part))) return undefined;
  const [x, y, w, h] = parts as number[];
  if (x! < -0.001 || y! < -0.001 || w! < CROP_MIN - 0.001 || h! < CROP_MIN - 0.001)
    return undefined;
  if (x! + w! > 1.001 || y! + h! > 1.001) return undefined;
  return clampCrop({ x: x!, y: y!, w: w!, h: h! });
}

/** Rounded and kept inside the image, never smaller than CROP_MIN. */
export function clampCrop(crop: ImageCrop): ImageCrop {
  const w = clamp(crop.w, CROP_MIN, 1);
  const h = clamp(crop.h, CROP_MIN, 1);
  const x = clamp(crop.x, 0, 1 - w);
  const y = clamp(crop.y, 0, 1 - h);
  return { x: round(x), y: round(y), w: round(w), h: round(h) };
}

export function sameCrop(
  a: ImageCrop | null | undefined,
  b: ImageCrop | null | undefined,
): boolean {
  if (!a || !b) return !a && !b;
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

/** Along one axis: where a view of `size` starts, around an area centred at `centre`. */
function place(centre: number, size: number): number {
  // Wider than the image: centred, the fill shows on both sides.
  if (size >= 1) return (1 - size) / 2;
  // Otherwise as much real photo as possible, the area still whole.
  return clamp(centre - size / 2, 0, 1 - size);
}

/**
 * What a frame of `frameAspect` (width over height) shows of an image with
 * this area: the area fits whole, centred, and the frame shows the photo
 * around it. The page's CSS (`.page-crop`) draws the same thing.
 *
 * `cover` (a full-width banner): the photo always fills the frame. Where the
 * frame's shape would need more than the photo has, the view shrinks to fit
 * inside it and trims the area's edges, instead of leaving bands to fill
 * (`.page-crop-frame[data-cover]`).
 */
export function fitArea(
  frameAspect: number,
  ratio: number,
  crop: ImageCrop,
  cover = false,
): ImageView {
  // In the image's own proportions (height 1, width ratio).
  const areaWidth = crop.w * ratio;
  const areaHeight = crop.h;
  const wider = areaWidth / areaHeight > frameAspect;
  const viewWidth = wider ? areaWidth : areaHeight * frameAspect;
  const viewHeight = wider ? areaWidth / frameAspect : areaHeight;
  const over = cover ? Math.max(1, viewWidth / ratio, viewHeight) : 1;
  const width = viewWidth / ratio / over;
  const height = viewHeight / over;
  return {
    left: place(crop.x + crop.w / 2, width),
    top: place(crop.y + crop.h / 2, height),
    width,
    height,
  };
}

/**
 * What a frame shows with no area chosen (object-fit: cover at this
 * position, 0–100 each way): the editor starts from it, so opening the editor
 * changes nothing until the box moves. For a banner (`cover` in fitArea) that
 * holds at every width once the area comes from the widest frame it shows in.
 */
export function coverArea(frameAspect: number, ratio: number, focusX = 50, focusY = 50): ImageCrop {
  const w = frameAspect >= ratio ? 1 : frameAspect / ratio;
  const h = frameAspect >= ratio ? ratio / frameAspect : 1;
  return clampCrop({ x: (1 - w) * (focusX / 100), y: (1 - h) * (focusY / 100), w, h });
}

/** The area moved by a share of the image, kept inside it. */
export function moveCrop(crop: ImageCrop, dx: number, dy: number): ImageCrop {
  return clampCrop({ ...crop, x: crop.x + dx, y: crop.y + dy });
}

/** Which sides a handle pulls: n, s, e, w, or a corner (ne, nw, se, sw). */
export type CropEdge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** The area with the sides of `edge` pulled by a share of the image (the other sides stay). */
export function resizeCrop(crop: ImageCrop, edge: CropEdge, dx: number, dy: number): ImageCrop {
  let { x, y, w, h } = crop;
  const right = x + w;
  const bottom = y + h;
  if (edge.includes("w")) {
    x = clamp(x + dx, 0, right - CROP_MIN);
    w = right - x;
  } else if (edge.includes("e")) {
    w = clamp(w + dx, CROP_MIN, 1 - x);
  }
  if (edge.includes("n")) {
    y = clamp(y + dy, 0, bottom - CROP_MIN);
    h = bottom - y;
  } else if (edge.includes("s")) {
    h = clamp(h + dy, CROP_MIN, 1 - y);
  }
  return clampCrop({ x, y, w, h });
}

/** The area grown (or shrunk) about its centre, for the keyboard. */
export function growCrop(crop: ImageCrop, dw: number, dh: number): ImageCrop {
  const w = clamp(crop.w + dw, CROP_MIN, 1);
  const h = clamp(crop.h + dh, CROP_MIN, 1);
  return clampCrop({ x: crop.x + (crop.w - w) / 2, y: crop.y + (crop.h - h) / 2, w, h });
}

/** The area's own width over height, for frames that take its shape (a logo). */
export function cropAspect(crop: ImageCrop, ratio: number): number {
  return (crop.w * ratio) / crop.h;
}
