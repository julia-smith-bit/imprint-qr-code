import { cn } from "@/lib/utils";

/**
 * Country flags, for the studio's phone country picker and the badge on a
 * contact page's numbers. The SVGs come from country-flag-icons (MIT) and are
 * served from /flags (scripts/copy-flag-icons.mjs): nothing loads from a third
 * party, and nothing here imports the phone library, so public pages stay light.
 */

const CODE = /^[A-Z]{2}$/;

let names: Intl.DisplayNames | null = null;

/** "India" for "IN", in English like the rest of the app; the code itself if unknown. */
export function countryName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** A 3:2 flag. Lazy by default: only the flags in view load. */
export function CountryFlag({
  code,
  lazy = true,
  title,
  className,
}: {
  code: string;
  lazy?: boolean;
  /** Shown on hover (the country's name), for a flag that stands alone. */
  title?: string;
  className?: string;
}) {
  if (!CODE.test(code)) return null;
  return (
    <img
      src={`/flags/${code}.svg`}
      alt=""
      title={title}
      width={20}
      height={14}
      loading={lazy ? "lazy" : "eager"}
      decoding="async"
      className={cn(
        "h-3.5 w-5 shrink-0 rounded-[2px] object-cover shadow-[0_0_0_1px_rgb(0_0_0/0.1)]",
        className,
      )}
    />
  );
}

/**
 * A flag on the corner of a round icon (a phone number's), so numbers from
 * different countries are told apart at a glance. The icon must be
 * `relative`. `ring` is the colour around the icon, so the badge stands
 * clear of it on any theme.
 */
export function FlagBadge({ code, ring }: { code: string; ring: string }) {
  if (!CODE.test(code)) return null;
  return (
    <CountryFlag
      code={code}
      title={countryName(code)}
      className={cn("absolute -bottom-0.5 -right-1.5 h-[0.8rem] w-[1.2rem] ring-2", ring)}
    />
  );
}
