import { useId } from "react";
import { GripVertical, Plus, X } from "lucide-react";
import { DropLine, MoveAnnouncer, PositionPicker } from "@/components/studio/position-picker";
import { useDragReorder, useMoveFeedback } from "@/components/studio/use-drag-reorder";
import { moveItem, positionOptions, shortLabel } from "@/lib/reorder";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  type ContactDraft,
  type ContactLinkRow,
} from "@/components/studio/drafts";
import { LogoDrop } from "@/components/studio/image-drop";
import { SocialFields } from "@/components/studio/social-fields";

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

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <LogoDrop
        label="Photo"
        noun="photo"
        hint="A portrait, shown in a circle"
        preview={imagePreview(draft.photo)}
        limits={PHOTO_UPLOAD}
        onChange={(upload) => set("photo", upload ? { id: null, upload } : NO_IMAGE)}
      />
      <LogoDrop
        label="Logo"
        hint="Your organization's mark"
        preview={imagePreview(draft.logo)}
        limits={LOGO_UPLOAD}
        onChange={(upload) => set("logo", upload ? { id: null, upload } : NO_IMAGE)}
      />
      <div className="flex flex-col gap-2 sm:col-span-2">
        <Label htmlFor={nameId}>Name</Label>
        <Input
          id={nameId}
          value={draft.name}
          maxLength={NAME_MAX}
          onChange={(event) => set("name", event.target.value)}
          placeholder="Ada Lovelace"
          autoComplete="name"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={jobId}>
          Job title <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={jobId}
          value={draft.jobTitle}
          maxLength={JOB_TITLE_MAX}
          onChange={(event) => set("jobTitle", event.target.value)}
          placeholder={draft.hints?.jobTitle ?? "Head of design"}
          autoComplete="organization-title"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={orgId}>Organization</Label>
        <Input
          id={orgId}
          value={draft.org}
          maxLength={ORG_MAX}
          onChange={(event) => set("org", event.target.value)}
          autoComplete="organization"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={pronounsId}>
          Pronouns <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={pronounsId}
          value={draft.pronouns}
          maxLength={PRONOUNS_MAX}
          onChange={(event) => set("pronouns", event.target.value)}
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
      </div>

      <TypedRows
        title="Phone"
        rows={draft.phones}
        labels={PHONE_LABELS}
        max={LIMITS.maxPhones}
        maxLength={PHONE_MAX}
        inputType="tel"
        autoComplete="tel"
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

      <div className="flex flex-col gap-2 sm:col-span-2">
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

      <div className="flex flex-col gap-2 sm:col-span-2">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor={noteId}>
            Note <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <span className="text-xs tabular-nums text-muted-foreground">
            {draft.note.length} / {NOTE_MAX}
          </span>
        </div>
        <Textarea
          id={noteId}
          value={draft.note}
          maxLength={NOTE_MAX}
          onChange={(event) => set("note", event.target.value)}
          placeholder="Happy to talk about print, type and small presses."
          rows={3}
          className="min-h-20"
        />
      </div>

      <div className="sm:col-span-2">
        <ExtraLinks
          rows={draft.links}
          onChange={(update) =>
            onChange((current) => ({ ...current, links: update(current.links) }))
          }
        />
      </div>

      <div className="sm:col-span-2">
        <SocialFields
          socials={draft.socials}
          onChange={(update) =>
            onChange((current) => ({ ...current, socials: update(current.socials) }))
          }
          max={LIMITS.maxSocials}
        />
      </div>

      <p className="text-xs text-muted-foreground sm:col-span-2">
        The code opens a contact page with a Save contact button. Anyone who scans it can see these
        details.
      </p>
    </div>
  );
}

/** Phones or emails: each with a type, up to the plan's limit. */
function TypedRows({
  title,
  rows,
  labels,
  max,
  maxLength,
  inputType,
  autoComplete,
  onAdd,
  onUpdate,
  onRemove,
}: {
  title: "Phone" | "Email";
  rows: readonly { key: string; label: string; value: string }[];
  labels: readonly string[];
  max: number;
  maxLength: number;
  inputType: "tel" | "email";
  autoComplete: string;
  onAdd: () => void;
  onUpdate: (key: string, patch: { label?: string; value?: string }) => void;
  onRemove: (key: string) => void;
}) {
  const baseId = useId();
  const noun = title === "Phone" ? "phone" : "email";
  return (
    <div className="flex flex-col gap-3 sm:col-span-2">
      {rows.map((row, index) => {
        // The first field keeps the plain label ("Phone"), as before lists existed.
        const name = index === 0 ? title : `${title} ${index + 1}`;
        const valueId = `${baseId}-value-${row.key}`;
        const typeId = `${baseId}-type-${row.key}`;
        return (
          <div
            key={row.key}
            className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-end gap-2"
          >
            <div className="flex flex-col gap-2">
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
            <div className="flex flex-col gap-2">
              <Label htmlFor={valueId}>{name}</Label>
              <Input
                id={valueId}
                type={inputType}
                value={row.value}
                maxLength={maxLength}
                onChange={(event) => onUpdate(row.key, { value: event.target.value })}
                autoComplete={index === 0 ? autoComplete : "off"}
              />
            </div>
            <button
              type="button"
              onClick={() => onRemove(row.key)}
              disabled={rows.length === 1}
              className="pressable inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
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
  onChange,
}: {
  rows: ContactLinkRow[];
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
  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={legendId}>
      <legend id={legendId} className="pb-1 text-sm font-medium text-foreground">
        Extra links <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      <MoveAnnouncer message={feedback.message} />
      {rows.length > 0 ? (
        <div className="flex flex-col gap-3" {...drag.listProps()}>
          {rows.map((row, index) => {
            const labelId = `${legendId}-label-${row.key}`;
            const urlId = `${legendId}-url-${row.key}`;
            return (
              <div
                key={row.key}
                {...drag.rowProps(index)}
                className={cn(
                  "relative flex flex-col gap-2 rounded-lg border border-border bg-card p-3 transition-opacity duration-quick",
                  drag.dragging === index && "opacity-50",
                )}
              >
                <DropLine
                  before={drag.dropBefore === index}
                  after={drag.dropBefore === rows.length && index === rows.length - 1}
                />
                <div className="flex items-center justify-between gap-3">
                  <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    {drag.enabled ? (
                      <span
                        {...drag.gripProps(index)}
                        className="-ml-1 inline-flex size-7 cursor-grab items-center justify-center rounded-md hover:text-foreground active:cursor-grabbing"
                        title="Drag to move"
                        aria-hidden
                      >
                        <GripVertical className="size-4" />
                      </span>
                    ) : null}
                    Extra link {index + 1}
                  </p>
                  <div className="flex items-center gap-0.5">
                    {rows.length > 1 ? (
                      <PositionPicker
                        name={`Extra link ${index + 1}`}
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
                      aria-label={`Remove extra link ${index + 1}`}
                    >
                      <X className="size-4" aria-hidden />
                      Remove
                    </button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor={labelId}>Label</Label>
                    <Input
                      id={labelId}
                      value={row.label}
                      maxLength={LABEL_MAX}
                      onChange={(event) => update(row.key, { label: event.target.value })}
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
                  </div>
                </div>
              </div>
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
        onClick={() => onChange((current) => [...current, emptyContactLinkRow()])}
      >
        <Plus />
        {rows.length >= max ? `Up to ${max} extra links` : "Add extra link"}
      </Button>
    </fieldset>
  );
}
