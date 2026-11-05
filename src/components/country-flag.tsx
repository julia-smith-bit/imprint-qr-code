import { countryName } from "@/lib/country-names";
import { cn } from "@/lib/utils";

/**
 * Country flags, for the studio's phone country picker and the badge on a
 * contact page's numbers. The SVGs come from country-flag-icons (MIT) and are
 * served from /flags (copied at build time): nothing loads from a third
 * party, and nothing here imports the phone library, so public pages stay light.
 */

const CODE = /^[A-Z]{2}$/;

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
      // The title is a country name from Intl, which the server and browser may word differently.
      suppressHydrationWarning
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
