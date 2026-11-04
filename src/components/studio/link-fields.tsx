import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Heading,
  ImagePlus,
  Plus,
  Crop,
  RefreshCw,
  Star,
  Type,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmojiInput, EmojiTextarea } from "@/components/studio/emoji-field";
import { graphemeCount } from "@/lib/text";
import { Label } from "@/components/ui/label";
import {
  BIO_MAX,
  COVER_UPLOAD,
  HEADER_MAX,
  LABEL_MAX,
  LOGO_UPLOAD,
  TEXT_BLOCK_MAX,
  TITLE_MAX,
  URL_MAX,
  normalizeLinkUrl,
} from "@/lib/creations";
import { FREE_ENTITLEMENTS } from "@/lib/entitlements";
import { cn } from "@/lib/utils";
import {
  NO_IMAGE,
  emptyLinkRow,
  emptyTextRow,
  imagePreview,
  withLogoArea,
  type ItemRow,
  type LinksDraft,
} from "@/components/studio/drafts";
import { ImageInput, LogoDrop, useImagePicker } from "@/components/studio/image-drop";
import { CropEditor } from "@/components/studio/crop-editor";
import { useFindCover } from "@/components/studio/find-cover";
import { coverFrameAspect, type CoverSlot } from "@/lib/bento";
import { coverArea } from "@/lib/crop";
import { DropLine, MoveAnnouncer, PositionPicker } from "@/components/studio/position-picker";
import { useDragReorder, useMoveFeedback } from "@/components/studio/use-drag-reorder";
import { moveItem, positionOptions, shortLabel } from "@/lib/reorder";
import { SocialFields } from "@/components/studio/social-fields";
import {
  CardFold,
  CardFoldButton,
  FoldAllButton,
  FoldRegion,
  FoldSection,
} from "@/components/studio/fold-section";
import { itemProblem, itemSummary, itemsSummary, problemsSummary } from "@/lib/studio-summary";
import type { SaveStatus } from "@/components/studio/use-creation-save";

/** The studio offers what the free plan allows (the server checks again). */
const LIMITS = FREE_ENTITLEMENTS;

/** What a row is, in the position picker ("Header: Menu"). */
function describeRow(row: ItemRow): string {
  if (row.type === "header") return `Header: ${shortLabel(row.text) || "(empty)"}`;
  if (row.type === "text") return `Text: ${shortLabel(row.text) || "(empty)"}`;
  return `Link: ${shortLabel(row.label) || "(no label yet)"}`;
}

/** How a moved row is named when the move is said out loud. */
function spokenName(row: ItemRow): string {
  const words = row.type === "link" ? row.label : row.text;
  const kind = row.type === "link" ? "link" : row.type === "header" ? "header" : "text";
  return words.trim() ? `${kind} “${shortLabel(words)}”` : `the empty ${kind}`;
}

export function LinkFields({
  draft,
  onChange,
  status,
}: {
  draft: LinksDraft;
  onChange: (update: (draft: LinksDraft) => LinksDraft) => void;
  status: SaveStatus;
}) {
  const titleId = useId();
  const bioId = useId();

  const links = draft.items.filter((row) => row.type === "link").length;
  const headers = draft.items.filter((row) => row.type === "header").length;
  const texts = draft.items.filter((row) => row.type === "text").length;
  const linkNumbers = new Map(
    draft.items.filter((row) => row.type === "link").map((row, index) => [row.key, index + 1]),
  );
  // Where each cover shows in the chosen layout, for its visible-area editor.
  const coverSlots: CoverSlot[] = draft.items.map((row) =>
    row.type === "link"
      ? {
          key: row.key,
          kind: "link",
          featured: row.featured,
          image: Boolean(imagePreview(row.image)),
        }
      : { key: row.key, kind: "text" },
  );

  function updateRow(key: string, patch: Partial<ItemRow>) {
    onChange((current) => ({
      ...current,
      items: current.items.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    }));
  }

  function move(index: number, delta: -1 | 1) {
    onChange((current) => ({ ...current, items: moveItem(current.items, index, index + delta) }));
  }

  const feedback = useMoveFeedback();
  /** Any position, from the picker or a drop: the rows between shift by one. */
  function moveTo(from: number, to: number) {
    const row = draft.items[from];
    if (!row) return;
    onChange((current) => ({ ...current, items: moveItem(current.items, from, to) }));
    feedback.moved(row.key, spokenName(row), to);
  }
  const drag = useDragReorder(draft.items.length, moveTo);

  /** One highlighted link at a time (the plan's limit): highlighting moves it. */
  function toggleFeatured(key: string) {
    onChange((current) => {
      const turningOn = !current.items.find((row) => row.key === key)?.featured;
      return {
        ...current,
        items: current.items.map((row) =>
          row.key === key
            ? { ...row, featured: turningOn }
            : turningOn && LIMITS.maxFeatured === 1
              ? { ...row, featured: false }
              : row,
        ),
      };
    });
  }

  /** A new row opens with its first field focused, ready to type. */
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    focusKey.current = null;
    document.getElementById(`${titleId}-first-${key}`)?.focus();
  }, [draft.items, titleId]);

  function addRow(row: ItemRow) {
    focusKey.current = row.key;
    onChange((current) => ({ ...current, items: [...current.items, row] }));
  }

  const problems = draft.items.filter((row) => itemProblem(row)).length;
  const rowKeys = draft.items.map((row) => row.key);

  return (
    <div className="flex flex-col">
      <FoldSection
        id="links:details"
        title="Page details"
        summary={draft.title.trim() ? shortLabel(draft.title, 40) : "No title yet"}
      >
        <LogoDrop
          label="Page logo"
          hint="Shown on a card at the top of the page"
          preview={imagePreview(draft.logo)}
          limits={LOGO_UPLOAD}
          onChange={(upload) =>
            onChange((current) => ({
              ...current,
              logo: upload ? { id: null, upload } : NO_IMAGE,
              // A new logo starts whole.
              theme: withLogoArea(current.theme, null),
            }))
          }
          area={draft.theme.logoCrop ?? null}
          onArea={(area) =>
            onChange((current) => ({ ...current, theme: withLogoArea(current.theme, area) }))
          }
        />

        <div className="flex flex-col gap-2">
          <Label htmlFor={titleId}>Page title</Label>
          <EmojiInput
            id={titleId}
            label="Page title"
            value={draft.title}
            max={TITLE_MAX}
            onValueChange={(title) => onChange((current) => ({ ...current, title }))}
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
              {graphemeCount(draft.bio)} / {BIO_MAX}
            </span>
          </div>
          <EmojiTextarea
            id={bioId}
            label="Bio"
            value={draft.bio}
            max={BIO_MAX}
            onValueChange={(bio) => onChange((current) => ({ ...current, bio }))}
            placeholder="Everything we make this season, in one place."
            rows={3}
            className="min-h-20"
          />
        </div>
      </FoldSection>

      <FoldSection
        id="links:items"
        title="Links"
        summary={itemsSummary(draft.items)}
        problem={problemsSummary(problems)}
      >
        <MoveAnnouncer message={feedback.message} />
        <FoldAllButton keys={rowKeys} noun="cards" />
        <ul className="flex flex-col gap-3" {...drag.listProps()}>
          {draft.items.map((row, index) => {
            const labelId = `${titleId}-first-${row.key}`;
            const urlId = `${titleId}-url-${row.key}`;
            const textId = `${titleId}-first-${row.key}`;
            const name =
              row.type === "link"
                ? `Link ${linkNumbers.get(row.key) ?? index + 1}`
                : row.type === "header"
                  ? "Section header"
                  : "Text";
            return (
              <CardFold key={row.key} id={row.key}>
                {(fold) => (
                  <li
                    {...drag.rowProps(index)}
                    className={cn(
                      "relative flex flex-col rounded-lg border bg-card p-3 transition-opacity duration-quick",
                      row.featured ? "border-foreground" : "border-border",
                      drag.dragging === index && "opacity-50",
                    )}
                  >
                    <DropLine
                      before={drag.dropBefore === index}
                      after={
                        drag.dropBefore === draft.items.length && index === draft.items.length - 1
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <div className="flex min-w-[10rem] flex-1 items-center gap-1">
                        {drag.enabled ? (
                          <span
                            {...drag.gripProps(index)}
                            className="-ml-1 inline-flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:text-foreground active:cursor-grabbing"
                            title="Drag to move"
                            aria-hidden
                          >
                            <GripVertical className="size-4" />
                          </span>
                        ) : null}
                        <CardFoldButton
                          open={fold.open}
                          onToggle={fold.toggle}
                          controls={fold.regionId}
                          name={
                            <>
                              {name}
                              {row.featured ? (
                                <span className="inline-flex items-center gap-0.5">
                                  · <Star className="size-3 fill-current" aria-hidden /> highlighted
                                </span>
                              ) : null}
                            </>
                          }
                          summary={itemSummary(row)}
                          problem={itemProblem(row)}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-0.5">
                        <PositionPicker
                          name={name}
                          index={index}
                          options={positionOptions(draft.items, index, describeRow)}
                          onMove={(to) => moveTo(index, to)}
                          focusToken={feedback.focusToken(row.key)}
                        />
                        {row.type === "link" ? (
                          <RowButton
                            label={row.featured ? `Stop highlighting ${name}` : `Highlight ${name}`}
                            pressed={row.featured}
                            onClick={() => toggleFeatured(row.key)}
                          >
                            <Star className={cn("size-4", row.featured && "fill-current")} aria-hidden />
                          </RowButton>
                        ) : null}
                        <RowButton
                          label={`Move ${name} up`}
                          disabled={index === 0}
                          onClick={() => move(index, -1)}
                        >
                          <ArrowUp className="size-4" aria-hidden />
                        </RowButton>
                        <RowButton
                          label={`Move ${name} down`}
                          disabled={index === draft.items.length - 1}
                          onClick={() => move(index, 1)}
                        >
                          <ArrowDown className="size-4" aria-hidden />
                        </RowButton>
                        <button
                          type="button"
                          onClick={() =>
                            onChange((current) => {
                              const items = current.items.filter((item) => item.key !== row.key);
                              return { ...current, items: items.length > 0 ? items : [emptyLinkRow()] };
                            })
                          }
                          className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
                          aria-label={`Remove ${name}`}
                        >
                          <X className="size-4" aria-hidden />
                          Remove
                        </button>
                      </div>
                    </div>
                    <FoldRegion id={fold.regionId} open={fold.open}>
                      <div className="flex flex-col gap-3 pt-3">
                        {row.type === "link" ? (
                          <>
                            <div className="flex flex-col gap-2">
                              <Label htmlFor={labelId}>Label</Label>
                              <EmojiInput
                                id={labelId}
                                label="Link label"
                                value={row.label}
                                max={LABEL_MAX}
                                onValueChange={(label) => updateRow(row.key, { label })}
                                placeholder={row.hint?.label ?? "Summer catalog"}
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
                                placeholder={row.hint?.url ?? "https://example.com/catalog.pdf"}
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
                              frame={coverFrameAspect(draft.layout, coverSlots, row.key)}
                              onChange={(patch) => updateRow(row.key, patch)}
                            />
                          </>
                        ) : row.type === "header" ? (
                          <div className="flex flex-col gap-2">
                            <Label htmlFor={textId}>Header</Label>
                            <EmojiInput
                              id={textId}
                              label="Header"
                              value={row.text}
                              max={HEADER_MAX}
                              onValueChange={(text) => updateRow(row.key, { text })}
                              placeholder="New this season"
                              autoComplete="off"
                            />
                          </div>
                        ) : (
                          <div className="flex flex-col gap-2">
                            <div className="flex items-baseline justify-between gap-3">
                              <Label htmlFor={textId}>Text</Label>
                              <span className="text-xs tabular-nums text-muted-foreground">
                                {graphemeCount(row.text)} / {TEXT_BLOCK_MAX}
                              </span>
                            </div>
                            <EmojiTextarea
                              id={textId}
                              label="Text block"
                              value={row.text}
                              max={TEXT_BLOCK_MAX}
                              onValueChange={(text) => updateRow(row.key, { text })}
                              placeholder={row.hint?.text ?? "Open Tuesday to Sunday, 8 am to 4 pm."}
                              rows={3}
                              className="min-h-20"
                            />
                          </div>
                        )}
                      </div>
                    </FoldRegion>
                  </li>
                )}
              </CardFold>
            );
          })}
        </ul>

        <div className="grid gap-2 sm:grid-cols-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => addRow(emptyLinkRow())}
            disabled={links >= LIMITS.maxLinks}
          >
            <Plus />
            {links >= LIMITS.maxLinks ? `Up to ${LIMITS.maxLinks} links` : "Add link"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addRow(emptyTextRow("header"))}
            disabled={headers >= LIMITS.maxHeaders}
          >
            <Heading />
            Add header
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => addRow(emptyTextRow("text"))}
            disabled={texts >= LIMITS.maxTextBlocks}
          >
            <Type />
            Add text
          </Button>
        </div>
      </FoldSection>

      <SocialFields
        foldId="links:socials"
        socials={draft.socials}
        onChange={(update) =>
          onChange((current) => ({ ...current, socials: update(current.socials) }))
        }
        max={LIMITS.maxSocials}
        position={draft.socialsAt}
        onPosition={(socialsAt) => onChange((current) => ({ ...current, socialsAt }))}
      />
    </div>
  );
}

function RowButton({
  label,
  pressed,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "pressable inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        pressed && "text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function coverStatus(row: ItemRow, saving: boolean): string {
  if (row.image.upload && row.found) {
    return saving ? "Cover found · saving" : "Cover found · not saved yet";
  }
  if (row.image.upload) return saving ? "Your cover · saving" : "Your cover · not saved yet";
  if (row.imageSource === "upload" && row.image.id) return "Your cover";
  if (row.imageSource === "none") return "No cover";
  const url = normalizeLinkUrl(row.url);
  if (!url) return "Add an address to find a cover";
  if (row.previewFor !== url) return saving ? "Finding a cover…" : "A cover is found when you save";
  if (row.image.id) return "Cover found automatically";
  return "No cover found. Upload the first page or a photo.";
}

function CoverPicker({
  row,
  saving,
  frame,
  onChange,
}: {
  row: ItemRow;
  saving: boolean;
  /** The shape of the frame this cover shows in (null: the layout shows no cover). */
  frame: number | null;
  onChange: (patch: Partial<ItemRow>) => void;
}) {
  const preview = imagePreview(row.image);
  const editorId = useId();
  const [adjusting, setAdjusting] = useState(false);
  const { error, pick } = useImagePicker(COVER_UPLOAD, (upload) =>
    onChange({
      image: { id: null, upload },
      imageSource: "upload",
      previewFor: null,
      crop: null,
      ratio: null,
      found: false,
    }),
  );
  const finder = useFindCover();
  const address = normalizeLinkUrl(row.url.trim());

  // Find again: looks the cover up now (5 times in 5 minutes).
  async function findAgain() {
    if (!address) return;
    const result = await finder.find(address);
    if (!result) return;
    if (result.state === "found") {
      onChange({
        image: { id: null, upload: result.upload },
        imageSource: "auto",
        previewFor: address,
        crop: null,
        ratio: null,
        found: true,
      });
    } else if (result.state === "none") {
      onChange({ image: NO_IMAGE, imageSource: "auto", previewFor: address, crop: null, ratio: null, found: false });
    } else {
      // Not signed in yet: found when the page is saved, as before.
      onChange({ image: NO_IMAGE, imageSource: "auto", previewFor: null, crop: null, ratio: null, found: false });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <ImageInput
          onFile={(file) => void pick(file)}
          label={`Cover for ${row.label || "this link"}`}
        >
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
            {finder.finding ? "Looking for a cover…" : coverStatus(row, saving)}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            <ImageInput onFile={(file) => void pick(file)} label="Upload cover">
              {() => (
                <span className="inline-flex min-h-8 items-center text-sm text-foreground underline decoration-border underline-offset-4">
                  Upload cover
                </span>
              )}
            </ImageInput>
            {address ? (
              <button
                type="button"
                disabled={finder.finding}
                onClick={() => void findAgain()}
                className="inline-flex min-h-8 items-center gap-1 text-sm text-muted-foreground hover:text-foreground disabled:opacity-60"
              >
                <RefreshCw
                  className={cn("size-3.5", finder.finding && "motion-safe:animate-spin")}
                  aria-hidden
                />
                {row.imageSource === "auto" ? "Find again" : "Find automatically"}
              </button>
            ) : null}
            {preview ? (
              <button
                type="button"
                aria-expanded={adjusting}
                aria-controls={editorId}
                onClick={() => setAdjusting((open) => !open)}
                className="inline-flex min-h-8 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <Crop className="size-3.5" aria-hidden />
                {adjusting ? "Done adjusting" : "Adjust visible area"}
              </button>
            ) : null}
            {preview ? (
              <button
                type="button"
                onClick={() =>
                  onChange({
                    image: NO_IMAGE,
                    imageSource: "none",
                    previewFor: null,
                    crop: null,
                    ratio: null,
                    found: false,
                  })
                }
                className="inline-flex min-h-8 items-center text-sm text-muted-foreground hover:text-foreground"
              >
                Remove
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {preview && adjusting ? (
        <div id={editorId}>
          <CropEditor
            src={preview}
            ratio={row.ratio}
            crop={row.crop}
            defaultCrop={(ratio) => coverArea(frame ?? 3 / 4, ratio)}
            frames={frame ? [{ aspect: frame }] : []}
            caption={
              frame
                ? "The bright area always shows in full; the dashed line is the card in this layout."
                : "The bright area always shows in full. Simple shows a cover only on a highlighted link; Visual and Bento show every cover."
            }
            onChange={(crop, ratio) => onChange({ crop, ratio })}
          />
        </div>
      ) : null}
      {error || finder.error ? (
        <p className="text-sm text-destructive" role="alert">
          {error ?? finder.error}
        </p>
      ) : null}
    </div>
  );
}
