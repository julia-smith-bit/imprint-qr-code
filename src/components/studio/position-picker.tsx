import { useEffect, useRef } from "react";
import { ChevronDown } from "lucide-react";
import type { PositionOption } from "@/lib/reorder";

/**
 * A card's position in its list. It reads as the number ("3"); opening it
 * (the native picker, on every device) lists every position with what sits
 * there now, and choosing one moves the card there.
 */
export function PositionPicker({
  name,
  index,
  options,
  onMove,
  focusToken,
}: {
  /** The card, as people read it ("Link 2"). */
  name: string;
  index: number;
  options: readonly PositionOption[];
  onMove: (to: number) => void;
  /** Changes when this card has just been moved: focus follows it. */
  focusToken?: number;
}) {
  const ref = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    if (!focusToken) return;
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [focusToken]);

  return (
    <span
      className="relative inline-flex h-9 min-w-12 items-center justify-center gap-0.5 rounded-md border border-border bg-card px-2 text-sm font-medium tabular-nums text-foreground focus-within:ring-2 focus-within:ring-ring hover:border-foreground/40"
      title="Move to position…"
    >
      <span aria-hidden>{index + 1}</span>
      <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
      <select
        ref={ref}
        value={index}
        onChange={(event) => {
          const to = Number(event.target.value);
          if (Number.isInteger(to) && to !== index) onMove(to);
        }}
        aria-label={`Position of ${name}: ${index + 1} of ${options.length}`}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** Where a dragged card will land: a line in the gap above (or below) a card. */
export function DropLine({ before, after = false }: { before: boolean; after?: boolean }) {
  if (!before && !after) return null;
  return (
    <span
      aria-hidden
      className={
        before
          ? "pointer-events-none absolute -top-[7px] left-0 right-0 h-0.5 rounded-full bg-foreground"
          : "pointer-events-none absolute -bottom-[7px] left-0 right-0 h-0.5 rounded-full bg-foreground"
      }
    />
  );
}

/** Says each move out loud for screen readers ("Moved Link 2 to position 6."). */
export function MoveAnnouncer({ message }: { message: string }) {
  return (
    <p className="sr-only" role="status" aria-live="polite">
      {message}
    </p>
  );
}
