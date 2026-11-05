import type { CSSProperties } from "react";
import type { ImageCrop } from "@/lib/crop";
import { cn } from "@/lib/utils";

/**
 * An image in its frame. With no visible area chosen it is exactly the image
 * the page always drew (`className`, `object-cover` at `position`). With one,
 * the area shows whole and the frame shows the photo around it (lib/crop.ts
 * `fitArea`; `.page-crop` in styles.css does the placing with container
 * units); where the photo runs out, a blurred copy of it fills the edge.
 * `cover` (the page banner): the photo always fills the frame, trimming the
 * area's edges in a frame much wider or taller than it, so nothing needs filling.
 * The frame is the nearest positioned ancestor, which must have a size.
 */
export function CroppedImage({
  src,
  crop,
  ratio,
  position,
  className,
  zoomClassName,
  fill = true,
  cover = false,
  loading,
  fetchPriority,
}: {
  src: string;
  crop?: ImageCrop | null;
  ratio?: number | null;
  /** Without an area: the object-position the page used before. */
  position?: string;
  /** The image's classes without an area (unchanged from before). */
  className?: string;
  /** Hover effects, on the image or, with an area, on the whole frame. */
  zoomClassName?: string;
  /** A blurred copy of the photo where it doesn't reach the frame's edges. */
  fill?: boolean;
  /** Always fill the frame with the photo (a full-width banner); no blurred copy. */
  cover?: boolean;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
}) {
  if (!crop || !ratio) {
    return (
      <img
        src={src}
        alt=""
        loading={loading}
        fetchPriority={fetchPriority}
        className={cn(className, zoomClassName)}
        style={position ? { objectPosition: position } : undefined}
      />
    );
  }
  const vars = {
    "--w": crop.w,
    "--h": crop.h,
    "--cx": crop.x + crop.w / 2,
    "--cy": crop.y + crop.h / 2,
    "--r": ratio,
  } as CSSProperties;
  return (
    <span
      className={cn("page-crop-frame", zoomClassName)}
      style={vars}
      data-cover={cover ? "" : undefined}
    >
      {/* Same address as the photo, so it loads when the photo does: an eager
          copy would fetch every lazy cover on the page at once. */}
      {fill && !cover ? (
        <img
          src={src}
          alt=""
          aria-hidden
          loading={loading}
          decoding="async"
          className="page-crop-fill"
        />
      ) : null}
      <img src={src} alt="" loading={loading} fetchPriority={fetchPriority} className="page-crop" />
    </span>
  );
}

/**
 * The area exactly, for a frame that takes its shape (a logo: give the
 * wrapper `aspect-ratio: cropAspect(crop, ratio)` and `position: relative`).
 */
export function exactAreaStyle(crop: ImageCrop): CSSProperties {
  return {
    position: "absolute",
    maxWidth: "none",
    width: `${100 / crop.w}%`,
    height: `${100 / crop.h}%`,
    left: `${(-crop.x / crop.w) * 100}%`,
    top: `${(-crop.y / crop.h) * 100}%`,
  };
}
