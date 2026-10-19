import { useId, type ReactNode } from "react";
import { TILE_FOCUS, optionClass } from "@/components/studio/option-styles";
import { cn } from "@/lib/utils";

export type ChoiceOption<T extends string> = {
  value: T;
  label: string;
  /** An icon or glyph that shows what the option does (decorative: the label names it). */
  icon: ReactNode;
  hint?: string;
};

/**
 * One choice out of a few, as tiles: a big icon with its name underneath.
 * Native radios inside labels, so arrow keys move between options and screen
 * readers hear "Corners, Soft, radio button, 2 of 3".
 */
export function ChoiceTiles<T extends string>({
  legend,
  hideLegend = false,
  value,
  options,
  onChange,
  size = "md",
  className,
}: {
  legend: string;
  hideLegend?: boolean;
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  size?: "md" | "sm";
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={cn("flex min-w-0 flex-col", className)}>
      <legend className={cn("pb-1.5 text-xs text-muted-foreground", hideLegend && "sr-only")}>
        {legend}
      </legend>
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                optionClass(selected),
                TILE_FOCUS,
                "flex min-w-0 flex-col items-center justify-center gap-1 px-1.5 text-center",
                size === "sm" ? "min-h-[3.25rem] py-1.5" : "min-h-16 py-2",
              )}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span
                aria-hidden
                className={cn(
                  "flex items-center justify-center [&_svg]:shrink-0",
                  size === "sm" ? "[&_svg]:size-5" : "[&_svg]:size-6",
                )}
              >
                {option.icon}
              </span>
              <span className="text-xs font-medium leading-tight text-balance">{option.label}</span>
              {option.hint ? (
                <span className="text-xs leading-snug text-muted-foreground">{option.hint}</span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
