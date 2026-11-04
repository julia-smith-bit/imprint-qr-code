import { useEffect, useId, useRef, type HTMLAttributes, type ReactNode } from "react";
import { GripVertical, PanelBottom, PanelTop, Plus, X } from "lucide-react";
import { SocialIcon } from "@/components/social-icon";
import { ChoiceTiles, type ChoiceOption } from "@/components/studio/choice-tiles";
import {
  CardFold,
  CardFoldButton,
  FoldAllButton,
  FoldRegion,
  FoldSection,
} from "@/components/studio/fold-section";
import {
  problemsSummary,
  socialProblem,
  socialSummary,
  socialsSummary,
} from "@/lib/studio-summary";
import { emptySocialRow, type SocialRow } from "@/components/studio/drafts";
import { DropLine, MoveAnnouncer, PositionPicker } from "@/components/studio/position-picker";
import { useDragReorder, useMoveFeedback } from "@/components/studio/use-drag-reorder";
import { moveItem, positionOptions, shortLabel } from "@/lib/reorder";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import type { SocialsPosition } from "@/lib/creations";
import {
  SOCIAL_PLATFORMS,
  SOCIAL_RULES,
  isSocialPlatform,
  parseSocialInput,
  socialName,
} from "@/lib/socials";

const POSITION_OPTIONS: readonly ChoiceOption<SocialsPosition>[] = [
  { value: "top", label: "Under the bio", icon: <PanelTop /> },
  { value: "bottom", label: "At the bottom", icon: <PanelBottom /> },
];

/** The same look as Input, for the platform picker. */
const SELECT_CLASS =
  "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-border transition-[box-shadow,border-color] duration-quick ease-out focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

/**
 * Social profiles: a platform and a username (or a pasted profile address).
 * Each is checked as you type, with the same rules the page uses; the page's
 * icon row links to an address Identicuz builds from the platform.
 */
export function SocialFields({
  foldId,
  socials,
  onChange,
  max,
  position,
  onPosition,
}: {
  /** Its section, remembered open or folded: "links:socials", "contact:socials". */
  foldId: string;
  socials: SocialRow[];
  onChange: (update: (socials: SocialRow[]) => SocialRow[]) => void;
  max: number;
  /** Where the row sits on a Link Hub (contact pages place it themselves). */
  position?: SocialsPosition;
  onPosition?: (position: SocialsPosition) => void;
}) {
  function update(key: string, patch: Partial<SocialRow>) {
    onChange((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  // The icons show in this order on the page.
  const feedback = useMoveFeedback();
  function moveTo(from: number, to: number) {
    const row = socials[from];
    if (!row) return;
    onChange((rows) => moveItem(rows, from, to));
    feedback.moved(row.key, `the ${socialName(row.platform)} profile`, to);
  }
  const drag = useDragReorder(socials.length, moveTo);
  const describe = (row: SocialRow) =>
    `${socialName(row.platform)}${row.value.trim() ? `: ${shortLabel(row.value, 20)}` : ""}`;

  /** A new profile opens with its username field focused. */
  const focusKey = useRef<string | null>(null);
  useEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    focusKey.current = null;
    document.querySelector<HTMLElement>(`[data-social-value="${key}"]`)?.focus();
  }, [socials]);

  const problems = socials.filter((row) => socialProblem(row)).length;

  return (
    <FoldSection
      id={foldId}
      title={
        <>
          Social profiles <span className="font-normal text-muted-foreground">(optional)</span>
        </>
      }
      summary={socialsSummary(socials)}
      problem={problemsSummary(problems)}
      hint="Shown as a row of icons. Type a username or paste the profile's address."
    >
      <MoveAnnouncer message={feedback.message} />
      <FoldAllButton keys={socials.map((row) => row.key)} noun="profiles" />
      {socials.length > 0 ? (
        <ul className="flex flex-col gap-3" {...drag.listProps()}>
          {socials.map((row, index) => (
            <CardFold key={row.key} id={row.key}>
              {(fold) => (
                <SocialRowFields
                  row={row}
                  index={index}
                  fold={fold}
                  onUpdate={(patch) => update(row.key, patch)}
                  onRemove={() => onChange((rows) => rows.filter((item) => item.key !== row.key))}
                  rowProps={drag.rowProps(index)}
                  dimmed={drag.dragging === index}
                  dropLine={
                    <DropLine
                      before={drag.dropBefore === index}
                      after={drag.dropBefore === socials.length && index === socials.length - 1}
                    />
                  }
                  grip={
                    drag.enabled ? (
                      <span
                        {...drag.gripProps(index)}
                        className="-ml-1 inline-flex size-7 shrink-0 cursor-grab items-center justify-center rounded-md text-muted-foreground hover:text-foreground active:cursor-grabbing"
                        title="Drag to move"
                        aria-hidden
                      >
                        <GripVertical className="size-4" />
                      </span>
                    ) : null
                  }
                  picker={
                    socials.length > 1 ? (
                      <PositionPicker
                        name={`Profile ${index + 1}`}
                        index={index}
                        options={positionOptions(socials, index, describe)}
                        onMove={(to) => moveTo(index, to)}
                        focusToken={feedback.focusToken(row.key)}
                      />
                    ) : null
                  }
                />
              )}
            </CardFold>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={socials.length >= max}
        onClick={() => {
          const row = emptySocialRow(nextPlatform(socials));
          focusKey.current = row.key;
          onChange((rows) => [...rows, row]);
        }}
      >
        <Plus />
        {socials.length >= max ? `Up to ${max} profiles` : "Add profile"}
      </Button>
      {position && onPosition && socials.length > 0 ? (
        <ChoiceTiles
          legend="Where the icons go"
          value={position}
          options={POSITION_OPTIONS}
          onChange={onPosition}
          className="sm:max-w-xs"
        />
      ) : null}
    </FoldSection>
  );
}

/** The first platform not used yet, so "Add profile" offers something new. */
function nextPlatform(rows: SocialRow[]) {
  const used = new Set(rows.map((row) => row.platform));
  return SOCIAL_PLATFORMS.find((platform) => !used.has(platform)) ?? "website";
}

function SocialRowFields({
  row,
  index,
  fold,
  onUpdate,
  onRemove,
  rowProps,
  dimmed,
  dropLine,
  grip,
  picker,
}: {
  row: SocialRow;
  index: number;
  fold: { open: boolean; toggle: () => void; regionId: string };
  onUpdate: (patch: Partial<SocialRow>) => void;
  onRemove: () => void;
  /** Drag and drop on the card (desktop only). */
  rowProps: HTMLAttributes<HTMLLIElement>;
  dimmed: boolean;
  dropLine: ReactNode;
  grip: ReactNode;
  picker: ReactNode;
}) {
  const platformId = useId();
  const valueId = useId();
  const hintId = useId();
  const name = socialName(row.platform);
  const invalid = row.value.trim() !== "" && parseSocialInput(row.platform, row.value) === null;
  const rule = SOCIAL_RULES[row.platform];
  // Named after the platform, so it never reads as the account's own username.
  const label =
    rule.kind === "handle"
      ? `${name} username`
      : rule.kind === "email"
        ? "Email address"
        : `${name} address`;

  return (
    <li
      {...rowProps}
      className={cn(
        "relative flex flex-col rounded-lg border border-border bg-card p-3 transition-opacity duration-quick",
        dimmed && "opacity-50",
      )}
    >
      {dropLine}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-[10rem] flex-1 items-center gap-1">
          {grip}
          <CardFoldButton
            open={fold.open}
            onToggle={fold.toggle}
            controls={fold.regionId}
            name={
              <>
                <SocialIcon platform={row.platform} className="size-3.5" />
                Profile {index + 1}
              </>
            }
            summary={socialSummary(row)}
            problem={socialProblem(row)}
          />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-0.5">
          {picker}
          <button
            type="button"
            onClick={onRemove}
            className="pressable inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground"
            aria-label={`Remove ${name} profile`}
          >
            <X className="size-4" aria-hidden />
            Remove
          </button>
        </div>
      </div>
      <FoldRegion id={fold.regionId} open={fold.open}>
      <div className="flex flex-col gap-2 pt-2">
      <div className="grid gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <Label htmlFor={platformId}>Platform</Label>
          <select
            id={platformId}
            value={row.platform}
            onChange={(event) => {
              const platform = event.target.value;
              if (isSocialPlatform(platform)) onUpdate({ platform });
            }}
            className={SELECT_CLASS}
          >
            {SOCIAL_PLATFORMS.map((platform) => (
              <option key={platform} value={platform}>
                {socialName(platform)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={valueId}>{label}</Label>
          <Input
            id={valueId}
            value={row.value}
            maxLength={200}
            onChange={(event) => onUpdate({ value: event.target.value })}
            placeholder={rule.placeholder}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode={rule.kind === "email" ? "email" : rule.kind === "url" ? "url" : undefined}
            aria-invalid={invalid}
            aria-describedby={invalid ? hintId : undefined}
            data-social-value={row.key}
          />
        </div>
      </div>
      {invalid ? (
        <p id={hintId} className="text-xs text-destructive" role="status">
          {rule.kind === "handle"
            ? `Use a ${name} username, or paste the profile's address.`
            : rule.kind === "email"
              ? "Check the email address."
              : rule.hosts.length > 0
                ? `Paste an address from ${rule.hosts.join(" or ")}.`
                : "Use a normal web address."}
        </p>
      ) : null}
      </div>
      </FoldRegion>
    </li>
  );
}
