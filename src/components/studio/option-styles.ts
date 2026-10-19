import { cn } from "@/lib/utils";

/** The studio's selected / unselected option look (Payload, Font, Link cards…). */
export function optionClass(selected: boolean): string {
  return cn(
    "pressable cursor-pointer rounded-md border duration-quick ease-out",
    selected
      ? "border-foreground bg-card text-foreground"
      : "border-border bg-card text-muted-foreground hover:border-foreground/40 hover:text-foreground",
  );
}

/** A visible keyboard focus ring for tiles whose radio input is visually hidden. */
export const TILE_FOCUS =
  "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background";
