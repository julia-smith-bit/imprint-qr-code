import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Crop, RotateCcw } from "lucide-react";
import {
  fitArea,
  growCrop,
  measureRatio,
  moveCrop,
  ratioFor,
  resizeCrop,
  type CropEdge,
  type ImageCrop,
  type ImageView,
  type MeasuredRatio,
} from "@/lib/crop";
import { cn } from "@/lib/utils";

/** A frame the image shows in, drawn as a dashed outline around the area. */
/** `cover`: the photo always fills this frame (a banner; lib/crop.ts fitArea). */
export type CropFrame = { aspect: number; round?: boolean; cover?: boolean };

type Drag = { mode: "move" | CropEdge; x: number; y: number; start: ImageCrop; box: DOMRect };

/** Handles: corners pull two sides, edges one. Hit areas stay inside the box. */
const HANDLES: readonly { edge: CropEdge; hit: string; mark: string }[] = [
  {
    edge: "nw",
    hit: "left-0 top-0 size-11 cursor-nwse-resize",
    mark: "left-1 top-1 size-3.5 border-l-[3px] border-t-[3px]",
  },
  {
    edge: "ne",
    hit: "right-0 top-0 size-11 cursor-nesw-resize",
    mark: "right-1 top-1 size-3.5 border-r-[3px] border-t-[3px]",
  },
  {
    edge: "sw",
    hit: "bottom-0 left-0 size-11 cursor-nesw-resize",
    mark: "bottom-1 left-1 size-3.5 border-b-[3px] border-l-[3px]",
  },
  {
    edge: "se",
    hit: "bottom-0 right-0 size-11 cursor-nwse-resize",
    mark: "bottom-1 right-1 size-3.5 border-b-[3px] border-r-[3px]",
  },
  {
    edge: "n",
    hit: "left-1/2 top-0 h-11 w-[40%] -translate-x-1/2 cursor-ns-resize",
    mark: "left-1/2 top-1 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white",
  },
  {
    edge: "s",
    hit: "bottom-0 left-1/2 h-11 w-[40%] -translate-x-1/2 cursor-ns-resize",
    mark: "bottom-1 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-white",
  },
  {
    edge: "w",
    hit: "left-0 top-1/2 h-[40%] w-11 -translate-y-1/2 cursor-ew-resize",
    mark: "left-1 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-white",
  },
  {
    edge: "e",
    hit: "right-0 top-1/2 h-[40%] w-11 -translate-y-1/2 cursor-ew-resize",
    mark: "right-1 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-white",
  },
];

const STEP = 0.01;
const BIG_STEP = 0.05;

function area(rect: ImageView | ImageCrop) {
  const [left, top, width, height] =
    "left" in rect
      ? [rect.left, rect.top, rect.width, rect.height]
      : [rect.x, rect.y, rect.w, rect.h];
  return {
    left: `${left * 100}%`,
    top: `${top * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  };
}

/**
 * The visible-area editor, the same for the page photo, logos, covers and
 * portraits. The whole image, with the area that always shows in full as a
 * bright box: drag it to move it, pull any edge or corner to resize it.
 * Dashed outlines show what each frame shows around it. From the keyboard:
 * arrows move it, Alt+arrows resize it. Nothing is chosen until the box
 * moves; Reset area goes back to the page's usual look.
 */
export function CropEditor({
  src,
  ratio: knownRatio,
  crop,
  defaultCrop,
  frames = [],
  caption,
  onMeasure,
  onChange,
}: {
  src: string;
  /** The image's width over its height, when already known (else measured here). */
  ratio: number | null;
  crop: ImageCrop | null;
  /** The box before an area is chosen: what the frame shows today. */
  defaultCrop: (ratio: number) => ImageCrop;
  frames?: readonly CropFrame[];
  caption?: string;
  /** The image's ratio, once it has loaded (for a ratio that wasn't stored). */
  onMeasure?: (ratio: number) => void;
  /** A new area (null: back to the usual look), with the image's ratio. */
  onChange: (crop: ImageCrop | null, ratio: number) => void;
}) {
  const hintId = useId();
  // Kept with the image it came from: a replaced image is measured afresh.
  const [measured, setMeasured] = useState<MeasuredRatio | null>(null);
  const ratio = ratioFor(src, knownRatio, measured);
  const boxRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<Drag | null>(null);
  // While dragging, the newest pointer position; applied once per frame.
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const frameId = useRef(0);
  const [dragging, setDragging] = useState(false);
  const shown = ratio ?? 3;
  // Tall images are narrowed so the editor stays a sensible height.
  const width = `${(shown / Math.max(shown, 2)) * 100}%`;
  const box = ratio ? (crop ?? defaultCrop(ratio)) : null;

  useEffect(() => () => cancelAnimationFrame(frameId.current), []);

  function start(event: PointerEvent<HTMLElement>, mode: Drag["mode"]) {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!box || !rect || rect.width === 0 || rect.height === 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { mode, x: event.clientX, y: event.clientY, start: box, box: rect };
    setDragging(true);
  }

  /** The latest pointer position, as one change to the area. */
  function apply() {
    frameId.current = 0;
    const current = drag.current;
    const point = pointer.current;
    pointer.current = null;
    if (!current || !point || !ratio) return;
    const dx = (point.x - current.x) / current.box.width;
    const dy = (point.y - current.y) / current.box.height;
    onChange(
      current.mode === "move"
        ? moveCrop(current.start, dx, dy)
        : resizeCrop(current.start, current.mode, dx, dy),
      ratio,
    );
  }

  // Pointers report far more often than the screen draws: one studio update
  // per frame keeps dragging smooth on a large draft.
  function move(event: PointerEvent<HTMLElement>) {
    if (!drag.current) return;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (!frameId.current) frameId.current = requestAnimationFrame(apply);
  }

  function end() {
    if (frameId.current) {
      cancelAnimationFrame(frameId.current);
      apply();
    }
    drag.current = null;
    setDragging(false);
  }

  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (!box || !ratio) return;
    const step = event.shiftKey ? BIG_STEP : STEP;
    const x = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    const y = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
    if (!x && !y) return;
    event.preventDefault();
    // Alt+Right widens, Alt+Left narrows, Alt+Up heightens, Alt+Down shortens.
    onChange(event.altKey ? growCrop(box, x * 2, -y * 2) : moveCrop(box, x, y), ratio);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="logo-well relative overflow-hidden p-0">
        <span
          ref={boxRef}
          className="relative mx-auto block select-none overflow-hidden"
          style={{ width, aspectRatio: String(shown) }}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            className="block size-full object-cover"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              const next = measureRatio(naturalWidth, naturalHeight);
              if (!next) return;
              setMeasured({ src, ratio: next });
              onMeasure?.(next);
            }}
          />
          {box && ratio ? (
            <>
              {frames.map((frame, index) => (
                <span
                  key={index}
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute border-2 border-dashed border-white/90",
                    frame.round && "rounded-full",
                  )}
                  style={area(fitArea(frame.aspect, ratio, box, frame.cover))}
                />
              ))}
              <span
                role="group"
                tabIndex={0}
                aria-label="Visible area"
                aria-describedby={hintId}
                className="absolute cursor-move touch-none rounded-[2px] shadow-[0_0_0_9999px_rgb(0_0_0/0.45)] outline outline-2 outline-white focus-visible:outline-[3px] focus-visible:outline-offset-2"
                style={area(box)}
                onPointerDown={(event) => start(event, "move")}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onKeyDown={onKey}
              >
                {HANDLES.map((handle) => (
                  <span
                    key={handle.edge}
                    aria-hidden
                    className={cn("absolute max-h-[50%] max-w-[50%] touch-none", handle.hit)}
                    onPointerDown={(event) => start(event, handle.edge)}
                  >
                    <span
                      className={cn(
                        "pointer-events-none absolute border-white drop-shadow-[0_1px_1px_rgb(0_0_0/0.5)]",
                        handle.mark,
                      )}
                    />
                  </span>
                ))}
              </span>
            </>
          ) : null}
        </span>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p id={hintId} className="min-w-0 flex-1 text-xs text-muted-foreground">
          {caption ?? "The bright area always shows in full."} Drag it to move it; pull an edge or
          corner to resize it. Keyboard: arrows move it, Alt+arrows resize it.
        </p>
        {crop && ratio ? (
          <button
            type="button"
            onClick={() => onChange(null, ratio)}
            className="inline-flex min-h-8 shrink-0 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Reset area
          </button>
        ) : null}
      </div>
      {box ? (
        // Said once a drag ends (or a key moves it), not at every step of a drag.
        <p className="sr-only" aria-live="polite">
          {dragging
            ? ""
            : `Shows ${Math.round(box.w * 100)}% by ${Math.round(box.h * 100)}% of the image.`}
        </p>
      ) : null}
    </div>
  );
}

/** Opens and closes a visible-area editor, the same wherever an image has one. */
export function AdjustAreaButton({
  open,
  onToggle,
  controls,
  className = "text-muted-foreground hover:text-foreground",
}: {
  open: boolean;
  onToggle: () => void;
  /** The editor's id. */
  controls: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn("inline-flex min-h-8 items-center gap-1 text-sm", className)}
    >
      <Crop className="size-3.5" aria-hidden />
      {open ? "Done adjusting" : "Adjust visible area"}
    </button>
  );
}
