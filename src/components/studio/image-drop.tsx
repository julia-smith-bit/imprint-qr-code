import { useId, useRef, useState, type ReactNode } from "react";
import { Crop, ImagePlus, X } from "lucide-react";
import { CropEditor } from "@/components/studio/crop-editor";
import { Label } from "@/components/ui/label";
import { coverArea } from "@/lib/crop";
import { readImageFile } from "@/lib/qr-client";
import type { CropSetting } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,image/gif";

/** Reads a picked/dropped file into a storable data URL, reporting errors. */
export function useImagePicker(
  limits: { max: number; maxChars: number; jpeg?: boolean },
  onImage: (dataUrl: string) => void,
) {
  const [error, setError] = useState<string | null>(null);
  async function pick(file: File) {
    setError(null);
    try {
      onImage(await readImageFile(file, limits));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read that image.");
    }
  }
  return { error, setError, pick };
}

/** Hidden file input + a click/drop target; `children` renders the target. */
export function ImageInput({
  onFile,
  className,
  label,
  children,
}: {
  onFile: (file: File) => void;
  className?: string;
  label?: string;
  children: (state: { dragging: boolean; inputId: string }) => ReactNode;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  return (
    <>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          // Allow picking the same file again after removing it.
          event.target.value = "";
        }}
      />
      <label
        htmlFor={inputId}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files[0];
          if (file) onFile(file);
        }}
        className={cn("cursor-pointer", className)}
      >
        {children({ dragging, inputId })}
      </label>
    </>
  );
}

/** Logo upload well: the preview keeps the logo's own shape (no cropping). */
export function LogoDrop({
  label,
  hint,
  preview,
  limits,
  noun = "logo",
  onChange,
  area,
  onArea,
  round = false,
}: {
  label: string;
  hint: string;
  preview: string | null;
  limits: { max: number; maxChars: number; jpeg?: boolean };
  /** What the well asks for ("Drop a photo…"). */
  noun?: string;
  onChange: (upload: string | null) => void;
  /** The visible area (lib/crop.ts); with onArea, the image can be adjusted. */
  area?: CropSetting | null;
  onArea?: (area: CropSetting | null) => void;
  /** Shown in a circle (a portrait): the editor draws it. */
  round?: boolean;
}) {
  const labelId = useId();
  const editorId = useId();
  const [adjusting, setAdjusting] = useState(false);
  const { error, setError, pick } = useImagePicker(limits, (dataUrl) => onChange(dataUrl));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label id={labelId}>{label}</Label>
        {preview ? (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              setError(null);
            }}
            className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
            Remove
          </button>
        ) : null}
      </div>
      <ImageInput
        onFile={(file) => void pick(file)}
        label={label}
        className="block"
      >
        {({ dragging }) => (
          <span
            className={cn(
              "logo-well pressable",
              dragging ? "border-foreground bg-card" : null,
            )}
          >
            <span className="flex min-w-0 items-center gap-3">
              {preview ? (
                <span className="flex h-14 min-w-14 max-w-32 shrink-0 items-center justify-center rounded-lg bg-background px-2 ring-1 ring-foreground/10">
                  <img src={preview} alt="" className="max-h-11 max-w-full object-contain" />
                </span>
              ) : (
                <span className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-well text-muted-foreground">
                  <ImagePlus className="size-5" aria-hidden />
                </span>
              )}
              <span
                className={cn(
                  "min-w-0 text-sm",
                  preview ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {preview ? `Replace ${noun}` : `Drop a ${noun}, or click to upload`}
                <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
              </span>
            </span>
          </span>
        )}
      </ImageInput>
      {preview && onArea ? (
        <button
          type="button"
          aria-expanded={adjusting}
          aria-controls={editorId}
          onClick={() => setAdjusting((open) => !open)}
          className="inline-flex min-h-8 items-center gap-1 self-start text-sm text-foreground underline decoration-border underline-offset-4"
        >
          <Crop className="size-3.5" aria-hidden />
          {adjusting ? "Done adjusting" : "Adjust visible area"}
        </button>
      ) : null}
      {preview && onArea && adjusting ? (
        <div id={editorId}>
          <CropEditor
            src={preview}
            ratio={area?.ratio ?? null}
            crop={area?.crop ?? null}
            defaultCrop={(ratio) => (round ? coverArea(1, ratio) : { x: 0, y: 0, w: 1, h: 1 })}
            frames={round ? [{ aspect: 1, round: true }] : []}
            caption={
              round
                ? "The bright area always shows in full; the dashed circle is the portrait."
                : `The bright area is the part of the ${noun} the page shows.`
            }
            onChange={(crop, ratio) => onArea(crop ? { crop, ratio } : null)}
          />
        </div>
      ) : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
