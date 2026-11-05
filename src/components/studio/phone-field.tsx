import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Command } from "cmdk";
import { Check, ChevronDown, Search } from "lucide-react";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import {
  PHONE_COUNTRIES,
  callingCode,
  countrySearchScore,
  eraseAcross,
  isRealPhone,
  phoneExample,
  switchPhoneCountry,
  typePhone,
  type CountryCode,
} from "@/lib/phone";
import { SHEET_MEDIA, useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

type CountryOption = { code: CountryCode; name: string; dial: string };

/** Every country, by English name, with its calling code. Built once: names come from Intl. */
let countryOptions: CountryOption[] | null = null;
function allCountries(): CountryOption[] {
  if (countryOptions) return countryOptions;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  countryOptions = PHONE_COUNTRIES.map((code) => ({
    code,
    name: names.of(code) ?? code,
    dial: callingCode(code),
  })).sort((a, b) => a.name.localeCompare(b.name, "en"));
  return countryOptions;
}

/**
 * A flag, served from /flags (scripts/copy-flag-icons.mjs). In the long list
 * each loads when it scrolls into view; the one on the button, right away.
 */
function Flag({ code, lazy = true, className }: { code: CountryCode; lazy?: boolean; className?: string }) {
  return (
    <img
      src={`/flags/${code}.svg`}
      alt=""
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

/** The searchable list: type a name, a code ("IN") or a dial code ("91", "+91"). */
function CountryList({
  value,
  autoFocus,
  onPick,
}: {
  value: CountryCode;
  autoFocus: boolean;
  onPick: (country: CountryCode) => void;
}) {
  const options = allCountries();
  const current = options.find((option) => option.code === value);
  return (
    <Command
      label="Countries"
      defaultValue={current?.name}
      loop
      // Each item's keywords are its code and dial code (below).
      filter={(name, search, keywords = []) =>
        countrySearchScore({ name, code: keywords[0] ?? "", dial: keywords[1] ?? "" }, search)
      }
      className="flex flex-col"
    >
      <div className="flex items-center gap-2 rounded-md border border-input bg-card px-3 shadow-border focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Command.Input
          autoFocus={autoFocus}
          placeholder="Search countries"
          className="h-10 w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
      <Command.List label="Countries" className="mt-2 max-h-72 overflow-y-auto overscroll-contain">
        <Command.Empty className="px-3 py-6 text-center text-sm text-muted-foreground">
          No country by that name or code.
        </Command.Empty>
        {options.map((option) => (
          <Command.Item
            key={option.code}
            value={option.name}
            keywords={[option.code, option.dial]}
            onSelect={() => onPick(option.code)}
            className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-foreground data-[selected=true]:bg-well"
          >
            <Flag code={option.code} />
            <span className="min-w-0 flex-1 truncate">{option.name}</span>
            <span className="tabular-nums text-muted-foreground">{option.dial}</span>
            <Check
              className={cn("size-4 shrink-0", option.code === value ? "opacity-100" : "opacity-0")}
              aria-hidden
            />
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
}

/**
 * The flag and dial code beside a phone number: opens the searchable list
 * (a popover with a mouse, a bottom sheet on phones and touch screens).
 */
function CountryPicker({
  value,
  numberLabel,
  onPick,
}: {
  value: CountryCode;
  /** "Phone 2": what the country belongs to, for screen readers. */
  numberLabel: string;
  onPick: (country: CountryCode) => void;
}) {
  const [open, setOpen] = useState(false);
  const sheet = useMedia(SHEET_MEDIA);
  const current = allCountries().find((option) => option.code === value);
  const dial = callingCode(value);
  function pick(country: CountryCode) {
    setOpen(false);
    onPick(country);
  }
  const trigger = (
    <button
      type="button"
      aria-label={`${numberLabel} country: ${current?.name ?? value} (${dial})`}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={sheet ? () => setOpen(true) : undefined}
      className={cn(
        "pressable inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 text-sm text-foreground shadow-border transition-[box-shadow,border-color] duration-quick ease-out hover:bg-well focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
        open && "bg-well",
      )}
    >
      <Flag code={value} lazy={false} />
      <span className="tabular-nums">{dial}</span>
      <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
    </button>
  );
  if (sheet) {
    return (
      <>
        {trigger}
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerContent className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <DrawerTitle className="px-1 pb-2 pt-2 text-sm font-medium text-foreground">
              Country for {numberLabel.toLowerCase()}
            </DrawerTitle>
            {/* No automatic focus: on a phone it would push the keyboard up over the list. */}
            <CountryList value={value} autoFocus={false} onPick={pick} />
          </DrawerContent>
        </Drawer>
      </>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      side="bottom"
      align="start"
      sideOffset={6}
      aria-label={`Country for ${numberLabel.toLowerCase()}`}
    >
      <CountryList value={value} autoFocus onPick={pick} />
    </Popover>
  );
}

/**
 * A phone number with its country: the flag and dial code before the field,
 * and the number formatted as its country writes it while it's typed, with
 * the caret kept beside the same digit (lib/phone.ts `typePhone`).
 */
export function PhoneField({
  id,
  label,
  value,
  country,
  autoComplete,
  maxLength,
  onChange,
}: {
  id: string;
  /** "Phone", "Phone 2". */
  label: string;
  value: string;
  country: CountryCode;
  autoComplete: string;
  maxLength: number;
  onChange: (patch: { value?: string; country?: CountryCode }) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Where the caret goes once React has written the formatted value.
  const caret = useRef<number | null>(null);
  const placeholder = useMemo(() => phoneExample(country), [country]);
  // Checked once the field is left, never mid-number (lengths vary by country).
  const [editing, setEditing] = useState(false);
  const wrong = !editing && value.trim() !== "" && !isRealPhone(value, country);
  const problemId = `${id}-problem`;
  const countryName = allCountries().find((option) => option.code === country)?.name ?? country;

  useLayoutEffect(() => {
    const input = inputRef.current;
    if (caret.current === null || !input || document.activeElement !== input) return;
    input.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  function apply(raw: string, at: number) {
    const typed = typePhone(raw, at, country);
    caret.current = typed.caret;
    onChange(typed.country === country ? { value: typed.value } : typed);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Backspace" && event.key !== "Delete") return;
    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    if (start !== input.selectionEnd) return;
    const erased = eraseAcross(value, start, event.key === "Backspace" ? "back" : "forward");
    if (!erased) return;
    event.preventDefault();
    apply(erased.raw, erased.caret);
  }

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 gap-2">
        <CountryPicker
          value={country}
          numberLabel={label}
          onPick={(next) => {
            onChange({ country: next, value: switchPhoneCountry(value, next) });
            // Back to the number, ready to type.
            window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
          }}
        />
        <Input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="tel"
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? problemId : undefined}
          onChange={(event) =>
            apply(event.target.value, event.target.selectionStart ?? event.target.value.length)
          }
          onKeyDown={onKeyDown}
          onFocus={() => setEditing(true)}
          onBlur={() => setEditing(false)}
          className="min-w-0 flex-1"
        />
      </div>
      <p id={problemId} className="text-xs text-destructive" aria-live="polite">
        {wrong
          ? `That isn't a full ${countryName} number. If it's from another country, pick its flag.`
          : ""}
      </p>
    </div>
  );
}
