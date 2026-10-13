import { cn } from "@/lib/utils";

/**
 * Pill toggle, the same control as the List/Cover view switch on public
 * Link Hubs (routes/l/$id.tsx), with text instead of icons.
 */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      className={cn("inline-flex rounded-full bg-card p-1 shadow-border", className)}
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            "pressable flex min-h-9 flex-1 items-center justify-center rounded-full px-3 text-sm font-medium duration-quick ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === option.value
              ? "bg-foreground text-background"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
