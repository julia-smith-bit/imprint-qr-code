import { useId } from "react";
import { ImagePlus, LayoutGrid, Plus, RefreshCw, Rows3, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  BIO_MAX,
  COVER_UPLOAD,
  LABEL_MAX,
  LINK_MAX,
  LOGO_UPLOAD,
  TITLE_MAX,
  URL_MAX,
  normalizeLinkUrl,
  type PageLayout,
} from "@/lib/creations";
import { cn } from "@/lib/utils";
import {
  NO_IMAGE,
  emptyLinkRow,
  imagePreview,
  type LinkRow,
  type LinksDraft,
} from "@/components/studio/drafts";
import { ImageInput, LogoDrop, useImagePicker } from "@/components/studio/image-drop";
import type { SyncStatus } from "@/components/studio/use-creation-sync";

export function LinkFields({
  draft,
  onChange,
  status,
}: {
  draft: LinksDraft;
  onChange: (update: (draft: LinksDraft) => LinksDraft) => void;
  status: SyncStatus;
}) {
  const titleId = useId();
  const bioId = useId();
  const layoutLegendId = useId();

  function updateRow(key: string, patch: Partial<LinkRow>) {
    onChange((current) => ({
      ...current,
      links: current.links.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    }));
  }

  return (
    <div className="flex flex-col gap-4">
      <LogoDrop
        label="Page logo"
        hint="Shown on a card at the top of the page"
        preview={imagePreview(draft.logo)}
        limits={LOGO_UPLOAD}
        onChange={(upload) =>
          onChange((current) => ({
            ...current,
            logo: upload ? { id: null, upload } : NO_IMAGE,
          }))
        }
      />

      <div className="flex flex-col gap-2">
        <Label htmlFor={titleId}>Page title</Label>
        <Input
          id={titleId}
          value={draft.title}
          maxLength={TITLE_MAX}
          onChange={(event) => {
            const title = event.target.value;
            onChange((current) => ({ ...current, title }));
          }}
          placeholder="Spring catalogs"
          autoComplete="off"
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={bioId}>
            Bio <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {draft.bio.length} / {BIO_MAX}
          </span>
        </div>
        <Textarea
          id={bioId}
          value={draft.bio}
          maxLength={BIO_MAX}
          onChange={(event) => {
            const bio = event.target.value;
            onChange((current) => ({ ...current, bio }));
          }}
          placeholder="Everything we make this season, in one place."
          rows={3}
          className="min-h-20"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend id={layoutLegendId} className="text-sm font-medium text-foreground">
          Link cards
        </legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby={layoutLegendId}>
          {(
            [
              { value: "simple", label: "Simple", hint: "Label and address", Icon: Rows3 },
              { value: "visual", label: "Visual", hint: "Cover image cards", Icon: LayoutGrid },
            ] as const
          ).map(({ value, label, hint, Icon }) => {
            const selected = draft.layout === value;
            return (
              <label
                key={value}
                className={cn(
                  "pressable flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 duration-quick ease-out",
                  selected
                    ? "border-foreground bg-card text-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name="link-layout"
                  value={value}
                  checked={selected}
                  onChange={() =>
                    onChange((current) => ({ ...current, layout: value as PageLayout }))
                  }
                  className="sr-only"
                />
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-xs">{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Visitors can switch views too. Covers are found automatically, or upload your own.
        </p>
      </fieldset>

      <ul className="flex flex-col gap-3">
        {draft.links.map((row, index) => {
          const labelId = `${titleId}-label-${row.key}`;
          const urlId = `${titleId}-url-${row.key}`;
          return (
            <li
              key={row.key}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs font-medium text-muted-foreground">Link {index + 1}</p>
                <button
                  type="button"
                  onClick={() =>
                    onChange((current) => {
                      const links = current.links.filter((item) => item.key !== row.key);
                      return { ...current, links: links.length > 0 ? links : [emptyLinkRow()] };
                    })
                  }
                  className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
                  aria-label={`Remove link ${index + 1}`}
                >
                  <X className="size-4" aria-hidden />
                  Remove
                </button>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={labelId}>Label</Label>
                <Input
                  id={labelId}
                  value={row.label}
                  maxLength={LABEL_MAX}
                  onChange={(event) => updateRow(row.key, { label: event.target.value })}
                  placeholder="Summer catalog"
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor={urlId}>Address</Label>
                <Input
                  id={urlId}
                  value={row.url}
                  maxLength={URL_MAX}
                  onChange={(event) => updateRow(row.key, { url: event.target.value })}
                  placeholder="https://example.com/catalog.pdf"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                />
              </div>
              <CoverPicker
                row={row}
                saving={status === "saving"}
                onChange={(patch) => updateRow(row.key, patch)}
              />
            </li>
          );
        })}
      </ul>

      <Button
        type="button"
        variant="outline"
        onClick={() =>
          onChange((current) => ({ ...current, links: [...current.links, emptyLinkRow()] }))
        }
        disabled={draft.links.length >= LINK_MAX}
      >
        <Plus />
        {draft.links.length >= LINK_MAX ? `Up to ${LINK_MAX} links` : "Add link"}
      </Button>
    </div>
  );
}

function coverStatus(row: LinkRow, saving: boolean): string {
  if (row.image.upload) return "Your cover · saving";
  if (row.imageSource === "upload" && row.image.id) return "Your cover";
  if (row.imageSource === "none") return "No cover";
  const url = normalizeLinkUrl(row.url);
  if (!url) return "Add an address to find a cover";
  if (row.previewFor !== url) return saving ? "Finding a cover…" : "A cover is found when it saves";
  if (row.image.id) return "Cover found automatically";
  return "No cover found. Upload the first page or a photo.";
}

function CoverPicker({
  row,
  saving,
  onChange,
}: {
  row: LinkRow;
  saving: boolean;
  onChange: (patch: Partial<LinkRow>) => void;
}) {
  const preview = imagePreview(row.image);
  const { error, pick } = useImagePicker(COVER_UPLOAD, (upload) =>
    onChange({ image: { id: null, upload }, imageSource: "upload", previewFor: null }),
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <ImageInput onFile={(file) => void pick(file)} label={`Cover for ${row.label || "this link"}`}>
          {({ dragging }) => (
            <span
              className={cn(
                "pressable relative flex aspect-[3/4] w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-well text-muted-foreground ring-1 ring-foreground/10",
                dragging ? "ring-2 ring-foreground" : null,
              )}
            >
              {preview ? (
                <img src={preview} alt="" className="absolute inset-0 size-full object-cover" />
              ) : (
                <ImagePlus className="size-4" aria-hidden />
              )}
            </span>
          )}
        </ImageInput>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {coverStatus(row, saving)}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <ImageInput onFile={(file) => void pick(file)} label="Upload cover">
              {() => (
                <span className="inline-flex min-h-8 items-center text-sm text-foreground underline decoration-border underline-offset-4">
                  Upload cover
                </span>
              )}
            </ImageInput>
            {row.imageSource !== "auto" ? (
              <button
                type="button"
                onClick={() =>
                  onChange({ image: NO_IMAGE, imageSource: "auto", previewFor: null })
                }
                className="inline-flex min-h-8 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className="size-3.5" aria-hidden />
                Find automatically
              </button>
            ) : null}
            {preview ? (
              <button
                type="button"
                onClick={() => onChange({ image: NO_IMAGE, imageSource: "none", previewFor: null })}
                className="inline-flex min-h-8 items-center text-sm text-muted-foreground hover:text-foreground"
              >
                Remove
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
