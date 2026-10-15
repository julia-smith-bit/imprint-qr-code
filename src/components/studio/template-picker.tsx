import { useId, useState } from "react";
import { LayoutTemplate } from "lucide-react";
import { ThemeScope } from "@/components/page-theme";
import { Button } from "@/components/ui/button";
import { templatesFor, type Template } from "@/lib/templates";
import { PRESETS, resolveTheme, type PresetId, type ResolvedTheme } from "@/lib/theme";

const SWATCHES = new Map<PresetId, ResolvedTheme>();
function swatch(preset: PresetId): ResolvedTheme {
  let theme = SWATCHES.get(preset);
  if (!theme) {
    theme = resolveTheme({ v: 1, preset });
    SWATCHES.set(preset, theme);
  }
  return theme;
}

/**
 * "Start from a template" for a new page: each template sets a theme and an
 * outline. Fields start empty with suggestions as placeholders, so nothing
 * goes public until the creator fills it in.
 */
export function TemplatePicker({
  kind,
  onPick,
}: {
  kind: "links" | "contact";
  onPick: (template: Template) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="self-start"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        <LayoutTemplate />
        {open ? "Hide templates" : "Start from a template"}
      </Button>
      {open ? (
        <div id={listId} role="group" aria-label="Templates" className="grid gap-2 sm:grid-cols-2">
          {templatesFor(kind).map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => {
                onPick(template);
                setOpen(false);
              }}
              className="pressable flex items-center gap-3 rounded-md border border-border bg-card p-2 text-left text-muted-foreground duration-quick ease-out hover:border-foreground/40 hover:text-foreground"
            >
              <span aria-hidden className="shrink-0">
                <ThemeScope
                  theme={swatch(template.preset)}
                  className="flex size-14 items-end justify-between rounded-sm p-1.5"
                >
                  <span className="font-display text-lg leading-none text-foreground">Aa</span>
                  <span className="size-2.5 rounded-full bg-primary" />
                </ThemeScope>
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium text-foreground">{template.name}</span>
                <span className="text-xs leading-snug">{template.description}</span>
                <span className="text-xs leading-snug">{PRESETS[template.preset].name} theme</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
