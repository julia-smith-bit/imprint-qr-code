import { useId } from "react";
import { Plus, X } from "lucide-react";
import { SocialIcon } from "@/components/social-icon";
import { Segmented } from "@/components/stats/segmented";
import { emptySocialRow, type SocialRow } from "@/components/studio/drafts";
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

const POSITION_OPTIONS: readonly { value: SocialsPosition; label: string }[] = [
  { value: "top", label: "Under the bio" },
  { value: "bottom", label: "At the bottom" },
];

/** The same look as Input, for the platform picker. */
const SELECT_CLASS =
  "flex h-11 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-border transition-[box-shadow,border-color] duration-quick ease-out focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

/**
 * Social profiles: a platform and a username (or a pasted profile address).
 * Each is checked as you type, with the same rules the page uses; the page's
 * icon row links to an address Imprint builds from the platform.
 */
export function SocialFields({
  socials,
  onChange,
  max,
  position,
  onPosition,
}: {
  socials: SocialRow[];
  onChange: (update: (socials: SocialRow[]) => SocialRow[]) => void;
  max: number;
  /** Where the row sits on a Link Hub (contact pages place it themselves). */
  position?: SocialsPosition;
  onPosition?: (position: SocialsPosition) => void;
}) {
  const legendId = useId();

  function update(key: string, patch: Partial<SocialRow>) {
    onChange((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  return (
    <fieldset className="flex flex-col gap-3" aria-labelledby={legendId}>
      <legend id={legendId} className="pb-1 text-sm font-medium text-foreground">
        Social profiles <span className="font-normal text-muted-foreground">(optional)</span>
      </legend>
      {socials.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {socials.map((row, index) => (
            <SocialRowFields
              key={row.key}
              row={row}
              index={index}
              onUpdate={(patch) => update(row.key, patch)}
              onRemove={() => onChange((rows) => rows.filter((item) => item.key !== row.key))}
            />
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={socials.length >= max}
          onClick={() => onChange((rows) => [...rows, emptySocialRow(nextPlatform(rows))])}
        >
          <Plus />
          {socials.length >= max ? `Up to ${max} profiles` : "Add profile"}
        </Button>
        {position && onPosition && socials.length > 0 ? (
          <Segmented
            label="Where the icons go"
            value={position}
            options={POSITION_OPTIONS}
            onChange={onPosition}
            className="shrink-0"
          />
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        Shown as a row of icons. Type a username or paste the profile&apos;s address.
      </p>
    </fieldset>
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
  onUpdate,
  onRemove,
}: {
  row: SocialRow;
  index: number;
  onUpdate: (patch: Partial<SocialRow>) => void;
  onRemove: () => void;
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
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <SocialIcon platform={row.platform} className="size-3.5" />
          Profile {index + 1}
        </p>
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
    </li>
  );
}
