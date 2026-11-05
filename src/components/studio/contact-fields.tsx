import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { GripVertical, ImagePlus, Plus, RefreshCw, X } from "lucide-react";
import { AdjustAreaButton, CropEditor } from "@/components/studio/crop-editor";
import { useFindCover } from "@/components/studio/find-cover";
import { normalizeLinkUrl } from "@/lib/addresses";
import { coverArea } from "@/lib/crop";
import { imageSrc } from "@/lib/images";
import { DropLine, MoveAnnouncer, PositionPicker } from "@/components/studio/position-picker";
import { useDragReorder, useMoveFeedback } from "@/components/studio/use-drag-reorder";
import { moveItem, positionOptions, shortLabel } from "@/lib/reorder";
import { PhoneField } from "@/components/studio/phone-field";
import { cleanPhoneCountry, guessPhoneCountry } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmojiInput, EmojiTextarea } from "@/components/studio/emoji-field";
import { graphemeCount } from "@/lib/text";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ADDRESS_MAX,
  EMAIL_LABELS,
  EMAIL_MAX,
  JOB_TITLE_MAX,
  LABEL_MAX,
  LOGO_UPLOAD,
  NAME_MAX,
  NOTE_MAX,
  ORG_MAX,
  PHONE_LABELS,
  PHONE_MAX,
  PHOTO_UPLOAD,
  PRONOUNS_MAX,
  URL_MAX,
} from "@/lib/creations";
import { FREE_ENTITLEMENTS } from "@/lib/entitlements";
import {
  NO_IMAGE,
  emptyContactLinkRow,
  emptyEmailRow,
  emptyPhoneRow,
  imagePreview,
  withLogoArea,
  type ContactDraft,
  type ContactLinkRow,
  type FoundCover,
} from "@/components/studio/drafts";
import { LogoDrop } from "@/components/studio/image-drop";
import { SocialFields } from "@/components/studio/social-fields";
import {
  CardFold,
  CardFoldButton,
  FoldAllButton,
  FoldRegion,
  FoldSection,
} from "@/components/studio/fold-section";
import { linkProblem, linkSummary, problemsSummary } from "@/lib/studio-summary";

/** The studio offers what the free plan allows (the server checks again). */
const LIMITS = FREE_ENTITLEMENTS;

const LABEL_NAMES: Record<string, string> = {
  mobile: "Mobile",
  work: "Work",
  home: "Home",
  other: "Other",
};

/** The same look as Input, for the small type pickers. */
const SELECT_CLASS =
  "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-border transition-[box-shadow,border-color] duration-quick ease-out focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

export function ContactFields({
  draft,
  onChange,
}: {
  draft: ContactDraft;
  onChange: (update: (draft: ContactDraft) => ContactDraft) => void;
}) {
  const nameId = useId();
  const jobId = useId();
  const orgId = useId();
  const pronounsId = useId();
  const urlId = useId();
  const addressId = useId();
  const noteId = useId();

  function set<K extends keyof ContactDraft>(key: K, value: ContactDraft[K]) {
    onChange((current) => ({ ...current, [key]: value }));
  }

  // A new number starts in the country of the numbers above it, or the
  // creator's own, guessed from the browser (here, not in the draft's
  // defaults: the server renders those).
  const needsCountry = draft.phones.some((row) => !row.country);
  useEffect(() => {
    if (!needsCountry) return;
    onChange((current) => {
      const known = current.phones.find((row) => row.country)?.country;
      const country = known || guessPhoneCountry(navigator.languages ?? [navigator.language]);
      return {
        ...current,
        phones: current.phones.map((row) => (row.country ? row : { ...row, country })),
      };
    });
  }, [needsCountry, onChange]);

  const hasPhoto = Boolean(imagePreview(draft.photo));
  const hasLogo = Boolean(imagePreview(draft.logo));
  const about = [draft.name, draft.jobTitle, draft.org].map((part) => part.trim()).filter(Boolean);
  const phones = draft.phones.filter((row) => row.value.trim()).length;
  const emails = draft.emails.filter((row) => row.value.trim()).length;
  const reach = [
    phones ? `${phones} ${phones === 1 ? "phone" : "phones"}` : null,
    emails ? `${emails} ${emails === 1 ? "email" : "emails"}` : null,
  ].filter(Boolean);
  const hasAddress = Boolean(draft.address.trim());
  const hasNote = Boolean(draft.note.trim());

  return (
    <div className="flex flex-col">
      <FoldSection
        id="contact:images"
        title="Photo & logo"
        summary={
          hasPhoto && hasLogo
            ? "Photo and logo"
            : hasPhoto
              ? "Photo"
              : hasLogo
                ? "Logo"
                : "None yet"
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <LogoDrop
            label="Photo"
            noun="photo"
            hint="A portrait, shown in a circle"
            preview={imagePreview(draft.photo)}
            limits={PHOTO_UPLOAD}
            onChange={(upload) =>
              onChange((current) => ({
                ...current,
                photo: upload ? { id: null, upload } : NO_IMAGE,
                // A new photo starts with the usual look.
                photoArea: null,
              }))
            }
            area={draft.photoArea}
            onArea={(area) => set("photoArea", area)}
            round
          />
          <LogoDrop
            label="Logo"
            hint="Your organization's mark"
            preview={imagePreview(draft.logo)}
            limits={LOGO_UPLOAD}
            onChange={(upload) =>
              onChange((current) => ({
                ...current,
                logo: upload ? { id: null, upload } : NO_IMAGE,
                theme: withLogoArea(current.theme, null),
              }))
            }
            area={draft.theme.logoCrop ?? null}
            onArea={(area) =>
              onChange((current) => ({ ...current, theme: withLogoArea(current.theme, area) }))
            }
          />
        </div>
      </FoldSection>

      <FoldSection
        id="contact:about"
        title="About"
        summary={about.length ? shortLabel(about.join(" · "), 48) : "Add a name"}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={nameId}>Name</Label>
            <EmojiInput
              id={nameId}
              label="Name"
              value={draft.name}
              max={NAME_MAX}
              onValueChange={(value) => set("name", value)}
              placeholder="Ada Lovelace"
              autoComplete="name"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={jobId}>
              Job title <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <EmojiInput
              id={jobId}
              label="Job title"
              value={draft.jobTitle}
              max={JOB_TITLE_MAX}
              onValueChange={(value) => set("jobTitle", value)}
              placeholder={draft.hints?.jobTitle ?? "Head of design"}
              autoComplete="organization-title"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={orgId}>Organization</Label>
            <EmojiInput
              id={orgId}
              label="Organization"
              value={draft.org}
              max={ORG_MAX}
              onValueChange={(value) => set("org", value)}
              autoComplete="organization"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={pronounsId}>
              Pronouns <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <EmojiInput
              id={pronounsId}
              label="Pronouns"
              value={draft.pronouns}
              max={PRONOUNS_MAX}
              onValueChange={(value) => set("pronouns", value)}
              placeholder="she/her"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={urlId}>Website</Label>
            <Input
              id={urlId}
              value={draft.website}
              maxLength={URL_MAX}
              onChange={(event) => set("website", event.target.value)}
              placeholder="example.com"
              autoComplete="url"
              spellCheck={false}
              autoCapitalize="off"
            />
            {draft.layout === "bento" ? (
              <ContactCoverField
                url={draft.website}
                cover={draft.websiteCover}
                onCover={(cover) => set("websiteCover", cover)}
              />
            ) : null}
          </div>
        </div>
      </FoldSection>

      <FoldSection
        id="contact:reach"
        title="Phones & emails"
        summary={reach.length ? reach.join(" · ") : "None yet"}
      >
        <TypedRows
          title="Phone"
          rows={draft.phones}
          labels={PHONE_LABELS}
          max={LIMITS.maxPhones}
          maxLength={PHONE_MAX}
          inputType="tel"
          autoComplete="tel"
          renderField={(row, field) => (
            <PhoneField
              {...field}
              value={row.value}
              country={cleanPhoneCountry(row.country)}
              maxLength={PHONE_MAX}
              onChange={(patch) =>
                onChange((current) => ({
                  ...current,
                  phones: current.phones.map((phone) =>
                    phone.key === row.key ? { ...phone, ...patch } : phone,
                  ),
                }))
              }
            />
          )}
          onAdd={() =>
            onChange((current) => ({ ...current, phones: [...current.phones, emptyPhoneRow()] }))
          }
          onUpdate={(key, patch) =>
            onChange((current) => ({
              ...current,
              phones: current.phones.map((row) =>
                row.key === key ? { ...row, ...(patch as Partial<typeof row>) } : row,
              ),
            }))
          }
          onRemove={(key) =>
            onChange((current) => ({
              ...current,
              phones: current.phones.filter((row) => row.key !== key),
            }))
          }
        />
        <TypedRows
          title="Email"
          rows={draft.emails}
          labels={EMAIL_LABELS}
          max={LIMITS.maxEmails}
          maxLength={EMAIL_MAX}
          inputType="email"
          autoComplete="email"
          onAdd={() =>
            onChange((current) => ({ ...current, emails: [...current.emails, emptyEmailRow()] }))
          }
          onUpdate={(key, patch) =>
            onChange((current) => ({
              ...current,
              emails: current.emails.map((row) =>
                row.key === key ? { ...row, ...(patch as Partial<typeof row>) } : row,
              ),
            }))
          }
          onRemove={(key) =>
            onChange((current) => ({
              ...current,
              emails: current.emails.filter((row) => row.key !== key),
            }))
          }
        />
      </FoldSection>

      <FoldSection
        id="contact:more"
        title="Address & note"
        summary={
          hasAddress && hasNote
            ? "Address and note"
            : hasAddress
              ? "Address"
              : hasNote
                ? "Note"
                : "None yet"
        }
      >
        <div className="flex flex-col gap-2">
          <Label htmlFor={addressId}>
            Address <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id={addressId}
            value={draft.address}
            maxLength={ADDRESS_MAX}
            onChange={(event) => set("address", event.target.value)}
            placeholder={draft.hints?.address ?? "12 Queen St W\nToronto, ON"}
            rows={3}
            className="min-h-20"
            autoComplete="street-address"
          />
          <p className="text-xs text-muted-foreground">
            Up to three lines. Visitors get an Open in Maps button.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor={noteId}>
              Note <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {graphemeCount(draft.note)} / {NOTE_MAX}
            </span>
          </div>
          <EmojiTextarea
            id={noteId}
            label="Note"
            value={draft.note}
            max={NOTE_MAX}
            onValueChange={(value) => set("note", value)}
            placeholder="Happy to talk about print, type and small presses."
            rows={3}
            className="min-h-20"
          />
        </div>
      </FoldSection>

      <ExtraLinks
        rows={draft.links}
        covers={draft.layout === "bento"}
        onChange={(update) => onChange((current) => ({ ...current, links: update(current.links) }))}
      />

      <SocialFields
        foldId="contact:socials"
        socials={draft.socials}
        onChange={(update) =>
          onChange((current) => ({ ...current, socials: update(current.socials) }))
        }
        max={LIMITS.maxSocials}
      />

      <p className="border-t border-border pt-4 text-xs text-muted-foreground">
        The code opens a contact page with a Save contact button. Anyone who scans it can see these
        details.
      </p>
    </div>
  );
}

/** Phones or emails: each with a type, up to the plan's limit. */
function TypedRows<Row extends { key: string; label: string; value: string }>({
  title,
  rows,
  labels,
  max,
  maxLength,
  inputType,
  autoComplete,
  renderField,
  onAdd,
  onUpdate,
  onRemove,
}: {
  title: "Phone" | "Email";
  rows: readonly Row[];
  labels: readonly string[];
  max: number;
  maxLength: number;
  inputType: "tel" | "email";
  autoComplete: string;
  /** Draws the value's field instead of a plain input (phones: the country and the number). */
  renderField?: (row: Row, field: { id: string; label: string; autoComplete: string }) => ReactNode;
  onAdd: () => void;
  onUpdate: (key: string, patch: { label?: string; value?: string }) => void;
  onRemove: (key: string) => void;
}) {
  const baseId = useId();
  const noun = title === "Phone" ? "phone" : "email";
  return (
    <div className="flex flex-col gap-3">
      {rows.map((row, index) => {
        // The first field keeps the plain label ("Phone"), as before lists existed.
        const name = index === 0 ? title : `${title} ${index + 1}`;
        const valueId = `${baseId}-value-${row.key}`;
        const typeId = `${baseId}-type-${row.key}`;
        return (
          // The label has a row of its own and the controls line up by their tops,
          // so a note under the value (a phone's problem) never lifts the field
          // away from the type and Remove beside it.
          <div
            key={row.key}
            className={cn(
              "grid items-start gap-2",
              // A number with its country needs the row's width on a phone:
              // the type and Remove sit above it there, then the label and the number.
              renderField
                ? "grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto]"
                : "grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto]",
            )}
          >
            <Label
              htmlFor={valueId}
              className={cn(
                renderField
                  ? "col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1"
                  : "col-start-2 row-start-1",
              )}
            >
              {name}
            </Label>
            <div
              className={cn(
                "col-start-1",
                renderField ? "row-start-1 sm:row-start-2" : "row-start-2",
              )}
            >
              <Label htmlFor={typeId} className="sr-only">
                {`${name} type`}
              </Label>
              <select
                id={typeId}
                value={row.label}
                onChange={(event) => onUpdate(row.key, { label: event.target.value })}
                className={SELECT_CLASS}
              >
                {labels.map((label) => (
                  <option key={label} value={label}>
                    {LABEL_NAMES[label] ?? label}
                  </option>
                ))}
              </select>
            </div>
            <div
              className={cn(
                "min-w-0",
                renderField
                  ? "col-span-2 row-start-3 sm:col-span-1 sm:col-start-2 sm:row-start-2"
                  : "col-start-2 row-start-2",
              )}
            >
              {renderField ? (
                renderField(row, {
                  id: valueId,
                  label: name,
                  autoComplete: index === 0 ? autoComplete : "off",
                })
              ) : (
                <Input
                  id={valueId}
                  type={inputType}
                  value={row.value}
                  maxLength={maxLength}
                  onChange={(event) => onUpdate(row.key, { value: event.target.value })}
                  autoComplete={index === 0 ? autoComplete : "off"}
                />
              )}
            </div>
            <button
              type="button"
              onClick={() => onRemove(row.key)}
              disabled={rows.length === 1}
              className={cn(
                renderField
                  ? "row-start-1 sm:col-start-3 sm:row-start-2"
                  : "col-start-3 row-start-2",
                "pressable inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
              )}
              aria-label={`Remove ${name}`}
              title={`Remove ${name}`}
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={onAdd}
        disabled={rows.length >= max}
      >
        <Plus />
        {rows.length >= max ? `Up to ${max} ${noun}s` : `Add ${noun}`}
      </Button>
    </div>
  );
}

/** A few extra links ("Book a call"), shown as rows under the details. */
function ExtraLinks({
  rows,
  covers,
  onChange,
}: {
  rows: ContactLinkRow[];
  /** Bento: each link shows its cover, with Find again and Adjust. */
  covers: boolean;
  onChange: (update: (rows: ContactLinkRow[]) => ContactLinkRow[]) => void;
}) {
  const legendId = useId();
  const max = LIMITS.maxContactLinks;
  function update(key: string, patch: Partial<ContactLinkRow>) {
    onChange((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }
  const feedback = useMoveFeedback();
  function moveTo(from: number, to: number) {
    const row = rows[from];
    if (!row) return;
    onChange((current) => moveItem(current, from, to));
    feedback.moved(
      row.key,
      row.label.trim() ? `“${shortLabel(row.label)}”` : `extra link ${from + 1}`,
      to,
    );
  }
  const drag = useDragReorder(rows.length, moveTo);
  const describe = (row: ContactLinkRow) => shortLabel(row.label) || "(no label yet)";

  /** A new link opens with its label field focused. */
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    focusKey.current = null;
    document.getElementById(`${legendId}-label-${key}`)?.focus();
  }, [rows, legendId]);

  const filled = rows.filter((row) => row.label.trim() || row.url.trim()).length;
  const problems = rows.filter((row) => linkProblem(row)).length;

  return (
    <FoldSection
      id="contact:links"
      title={
        <>
          Extra links <span className="font-normal text-muted-foreground">(optional)</span>
        </>
      }
      summary={filled ? `${filled} ${filled === 1 ? "link" : "links"}` : "None yet"}
      problem={problemsSummary(problems)}
    >
      <MoveAnnouncer message={feedback.message} />
      <FoldAllButton keys={rows.map((row) => row.key)} noun="links" />
      {rows.length > 0 ? (
        <div className="flex flex-col gap-3" {...drag.listProps()}>
          {rows.map((row, index) => {
            const labelId = `${legendId}-label-${row.key}`;
            const urlId = `${legendId}-url-${row.key}`;
            const name = `Extra link ${index + 1}`;
            return (
              <CardFold key={row.key} id={row.key}>
                {(fold) => (
                  <div
                    {...drag.rowProps(index)}
                    className={cn(
                      "relative flex flex-col rounded-lg border border-border bg-card p-3 transition-opacity duration-quick",
                      drag.dragging === index && "opacity-50",
                    )}
                  >
                    <DropLine
                      before={drag.dropBefore === index}
                      after={drag.dropBefore === rows.length && index === rows.length - 1}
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
                          name={name}
                          summary={linkSummary(row)}
                          problem={linkProblem(row)}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-0.5">
                        {rows.length > 1 ? (
                          <PositionPicker
                            name={name}
                            index={index}
                            options={positionOptions(rows, index, describe)}
                            onMove={(to) => moveTo(index, to)}
                            focusToken={feedback.focusToken(row.key)}
                          />
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            onChange((current) => current.filter((item) => item.key !== row.key))
                          }
                          className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
                          aria-label={`Remove ${name.toLowerCase()}`}
                        >
                          <X className="size-4" aria-hidden />
                          Remove
                        </button>
                      </div>
                    </div>
                    <FoldRegion id={fold.regionId} open={fold.open}>
                      <div className="grid gap-2 pt-2 sm:grid-cols-2">
                        <div className="flex flex-col gap-2">
                          <Label htmlFor={labelId}>Label</Label>
                          <EmojiInput
                            id={labelId}
                            label="Link label"
                            value={row.label}
                            max={LABEL_MAX}
                            onValueChange={(label) => update(row.key, { label })}
                            placeholder={row.hint?.label ?? "Book a call"}
                            autoComplete="off"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <Label htmlFor={urlId}>Address</Label>
                          <Input
                            id={urlId}
                            value={row.url}
                            maxLength={URL_MAX}
                            onChange={(event) => update(row.key, { url: event.target.value })}
                            placeholder={row.hint?.url ?? "example.com/book"}
                            inputMode="url"
                            autoComplete="off"
                            spellCheck={false}
                            autoCapitalize="off"
                          />
                          {covers ? (
                            <ContactCoverField
                              url={row.url}
                              cover={row.cover}
                              onCover={(cover) => update(row.key, { cover })}
                            />
                          ) : null}
                        </div>
                      </div>
                    </FoldRegion>
                  </div>
                )}
              </CardFold>
            );
          })}
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={rows.length >= max}
        onClick={() => {
          const row = emptyContactLinkRow();
          focusKey.current = row.key;
          onChange((current) => [...current, row]);
        }}
      >
        <Plus />
        {rows.length >= max ? `Up to ${max} extra links` : "Add extra link"}
      </Button>
    </FoldSection>
  );
}

/**
 * A contact page's cover (bento): found automatically for the website or an
 * extra link. Find again looks it up now (5 times in 5 minutes); Adjust
 * picks the part that always shows in full.
 */
function ContactCoverField({
  url,
  cover,
  onCover,
}: {
  url: string;
  cover: FoundCover | undefined;
  onCover: (cover: FoundCover) => void;
}) {
  const editorId = useId();
  const [adjusting, setAdjusting] = useState(false);
  const finder = useFindCover();
  const address = normalizeLinkUrl(url.trim());
  if (!address) return null;
  // A cover belongs to the address it was found for.
  const current = cover?.previewFor === address ? cover : null;
  const src = current?.upload ?? (current?.imageId ? imageSrc(current.imageId) : null);
  const status = finder.finding
    ? "Looking for a cover…"
    : current?.upload
      ? "Cover found · not saved yet"
      : src
        ? "Cover found automatically"
        : current
          ? "No cover found for this address."
          : "A cover is found when you save";

  async function findAgain() {
    if (!address) return;
    const result = await finder.find(address);
    if (!result) return;
    if (result.state === "found") {
      onCover({
        imageId: null,
        previewFor: address,
        upload: result.upload,
        crop: null,
        ratio: null,
      });
    } else if (result.state === "none") {
      onCover({ imageId: null, previewFor: address });
    } else {
      onCover({ imageId: null, previewFor: null });
    }
  }

  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex items-center gap-3">
        <span className="relative flex aspect-square w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-well text-muted-foreground ring-1 ring-foreground/10">
          {src ? (
            <img src={src} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <ImagePlus className="size-4" aria-hidden />
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {status}
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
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
              Find again
            </button>
            {src ? (
              <AdjustAreaButton
                open={adjusting}
                onToggle={() => setAdjusting((open) => !open)}
                controls={editorId}
              />
            ) : null}
          </div>
        </div>
      </div>
      {src && current && adjusting ? (
        <div id={editorId}>
          <CropEditor
            src={src}
            ratio={current.ratio ?? null}
            crop={current.crop ?? null}
            defaultCrop={(ratio) => coverArea(1, ratio)}
            frames={[{ aspect: 1 }]}
            caption="The bright area always shows in full; the dashed line is a square tile."
            onChange={(crop, ratio) => onCover({ ...current, crop, ratio })}
          />
        </div>
      ) : null}
      {finder.error ? (
        <p className="text-sm text-destructive" role="alert">
          {finder.error}
        </p>
      ) : null}
    </div>
  );
}
