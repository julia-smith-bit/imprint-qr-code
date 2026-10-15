import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { normalizeHex } from "@/lib/qr";

/**
 * A color picker with an editable hex field beside it. The hex draft can be
 * mid-edit; a full value commits as you type, a short one (#abc) on blur.
 */
export function ColorField({
  colorId,
  hexId,
  label,
  value,
  draft,
  onDraftChange,
  onCommit,
}: {
  colorId: string;
  hexId: string;
  label: string;
  value: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onCommit: (value: string) => void;
}) {
  const invalid = draft !== value && normalizeHex(draft) === null;

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={colorId}>{label}</Label>
      <div className="flex gap-2">
        <input
          id={colorId}
          type="color"
          value={value}
          onChange={(event) => onCommit(event.target.value)}
          className="size-11 shrink-0 rounded-md shadow-border"
          aria-label={`${label} color picker`}
        />
        <Input
          id={hexId}
          value={draft}
          onChange={(event) => {
            const next = event.target.value;
            onDraftChange(next);
            const hex = normalizeHex(next, { short: false });
            if (hex) onCommit(hex);
          }}
          onBlur={() => {
            const hex = normalizeHex(draft);
            if (hex) onCommit(hex);
            else onDraftChange(value);
          }}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label={`${label} hex value`}
          aria-invalid={invalid}
          className="font-mono uppercase"
        />
      </div>
    </div>
  );
}

/**
 * A ColorField for a value owned elsewhere (the page theme), keeping its own
 * hex draft. When the value changes from outside (a preset, "Reset"), the
 * draft follows it.
 */
export function ThemeColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const colorId = useId();
  const hexId = useId();
  const [draft, setDraft] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setDraft(value);
  }
  return (
    <ColorField
      colorId={colorId}
      hexId={hexId}
      label={label}
      value={value}
      draft={draft}
      onDraftChange={setDraft}
      onCommit={(hex) => {
        const normalized = normalizeHex(hex);
        if (normalized) onChange(normalized);
      }}
    />
  );
}
