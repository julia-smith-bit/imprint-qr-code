/**
 * Phone numbers on contact pages, read and written with libphonenumber-js
 * (Google's libphonenumber data: every country's lengths, area codes and
 * groupings). See plans/phone-formats.md.
 *
 * - Each number has a country, picked beside it in the studio. A number
 *   written with "+" is read by its own country code; one without is read in
 *   its country, so "98765 43210" set to India is an Indian mobile, never a
 *   US-looking (987) 654-3210.
 * - While typing, the field formats the number the way its country writes
 *   it at home: "(567) 345-6789", "020 7946 0018", "98765 43210".
 * - On the page, North American numbers (+1: the US, Canada, the Caribbean)
 *   show the US way, "(567) 345-6789", with "+1 " in front when it was
 *   written. Every other number shows internationally, "+44 20 7946 0018": a
 *   page is scanned anywhere, and the code is what lets a visitor abroad dial.
 * - A number the data says can't exist is left as written.
 *
 * Each number also gets its E.164 form ("+15673456789"), for `tel:` links and
 * saved contacts. Pure: the studio, saving (by a person or an agent) and
 * reading a page all use it.
 */
import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  getExampleNumber,
  isSupportedCountry,
  parsePhoneNumberFromString,
  validatePhoneNumberLength,
  type CountryCode,
} from "libphonenumber-js";
import metadata from "libphonenumber-js/metadata.min.json";
import examples from "libphonenumber-js/mobile/examples";
import { countryName, inCountry } from "./country-names.ts";
import { UNSERVED_COUNTRIES } from "./geo.ts";

export type { CountryCode };

/** Numbers are read as this country's when nothing else says. */
export const DEFAULT_PHONE_COUNTRY: CountryCode = "US";

/**
 * Every country a number can be read in: not the ones the app doesn't serve
 * (lib/geo.ts, the one list sign-up and the firewall follow too).
 */
export const PHONE_COUNTRIES: readonly CountryCode[] = getCountries().filter(
  (country) => !UNSERVED_COUNTRIES.has(country),
);

function served(code: string): code is CountryCode {
  return isSupportedCountry(code) && !UNSERVED_COUNTRIES.has(code);
}

/** A number's country from untrusted input, or the default. */
export function cleanPhoneCountry(value: unknown): CountryCode {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return served(code) ? code : DEFAULT_PHONE_COUNTRY;
}

/** "+91" for "IN". */
export function callingCode(country: CountryCode): string {
  return `+${getCountryCallingCode(country)}`;
}

/**
 * The country a calling code mostly means ("44" → GB, not Jersey; "1" → US),
 * as the data lists it first. Null when that country isn't served: "+7" is
 * mostly Russia, and a Russian number must never pass for a Kazakh one.
 */
function mainCountry(code: string): CountryCode | null {
  const first = (metadata.country_calling_codes as Record<string, string[]>)[code]?.[0];
  return first && served(first) ? first : null;
}

/**
 * The served country a parsed number belongs to: its own when the data says
 * (null for an unserved one), else the picked country when the code matches,
 * else the code's main country.
 */
function ownerOf(
  parsed: { country?: CountryCode; countryCallingCode: string },
  picked: CountryCode,
): CountryCode | null {
  if (parsed.country) return served(parsed.country) ? parsed.country : null;
  return getCountryCallingCode(picked) === parsed.countryCallingCode
    ? picked
    : mainCountry(parsed.countryCallingCode);
}

/**
 * A number as the page shows it, as a phone dials it (null: couldn't tell),
 * and the country it belongs to (null: couldn't tell).
 */
export type FormattedPhone = { display: string; tel: string | null; country: CountryCode | null };

/** Digits and the usual separators only: anything else ("ext. 12") is left alone. */
const PLAIN = /^\+?[\d\s().\-/]+$/;

export function formatPhone(value: string, country: CountryCode = DEFAULT_PHONE_COUNTRY): FormattedPhone {
  const trimmed = value.trim();
  const unchanged = { display: value, tel: null, country: null };
  if (!PLAIN.test(trimmed)) return unchanged;
  const parsed = parsePhoneNumberFromString(trimmed, country);
  if (!parsed || !parsed.isValid()) return unchanged;
  const tel = parsed.number;
  const owner = ownerOf(parsed, country);
  if (parsed.countryCallingCode === "1") {
    // "+1 …" or the long-distance "1 …": the country code was written, so it stays.
    const digits = trimmed.replace(/\D/g, "");
    const withCode = trimmed.startsWith("+") || (digits.length === 11 && digits[0] === "1");
    const national = parsed.formatNational();
    return { display: withCode ? `+1 ${national}` : national, tel, country: owner };
  }
  return { display: parsed.formatInternational(), tel, country: owner };
}

// ---------- the studio's phone field

/** What a phone field holds after a keystroke: the text, where the caret goes, the country. */
export type TypedPhone = { value: string; caret: number; country: CountryCode };

/**
 * The characters that make a number: digits, and a "+" before them. Text
 * before the number ("Tel: +44 …", pasted from a card) is ignored, so its
 * "+" still counts.
 */
function significant(text: string): string {
  const start = text.search(/[+\d]/);
  if (start < 0) return "";
  const number = text.slice(start);
  return (number.startsWith("+") ? "+" : "") + number.replace(/\D/g, "");
}

/** "… x12", "… ext. 12", "… #12": an extension after a number. */
const EXTENSION = /\s*(?:ext(?:ension)?\.?|x|#)\s*(\d*)\s*$/i;

/** The number and, when one follows it, its extension's digits ("" while it's being typed). */
function splitExtension(raw: string): { number: string; extension: string | null } {
  const match = EXTENSION.exec(raw);
  if (!match || !/\d/.test(raw.slice(0, match.index))) return { number: raw, extension: null };
  return { number: raw.slice(0, match.index), extension: match[1] ?? "" };
}

/** Just after the `count`-th digit (or "+") in a formatted value. */
function caretAfter(value: string, count: number): number {
  if (count <= 0) return 0;
  let seen = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (/[\d+]/.test(value[index]!)) {
      seen += 1;
      if (seen === count) return index + 1;
    }
  }
  return value.length;
}

/**
 * A keystroke in a phone field: the text formatted as the number's country
 * writes it, with the caret kept beside the same digit. Typing "+" and a
 * code switches the country ("+44 …" → the UK); North American numbers keep
 * the US form after their "+1".
 *
 * An extension stays in sight as " x12", never folded into the number's
 * digits; `phoneProblem` then says it can't be saved yet, so nothing is lost
 * without the person knowing.
 */
export function typePhone(raw: string, caret: number, country: CountryCode): TypedPhone {
  const { number, extension } = splitExtension(raw);
  const clean = significant(number);
  const before = significant(number.slice(0, caret)).length;
  let value: string;
  let next = country;
  if (clean.startsWith("+")) {
    const typing = new AsYouType();
    value = typing.input(clean);
    const code = typing.getCallingCode();
    if (code) {
      // An unserved country's number (+7 495 …, Moscow) leaves the flag as it is.
      next = ownerOf({ country: typing.getCountry(), countryCallingCode: code }, country) ?? country;
    }
    if (code === "1") value = `+1 ${new AsYouType("US").input(clean.slice(2))}`.trimEnd();
  } else {
    value = new AsYouType(country).input(clean);
  }
  const full = extension === null ? value : `${value} x${extension}`;
  // In the extension: its end. After the number's last digit: the number's end.
  const caretAt =
    caret > number.length
      ? full.length
      : before >= clean.length
        ? value.length
        : caretAfter(value, before);
  return { value: full, caret: caretAt, country: next };
}

/**
 * Backspace (or Delete) on a bracket, space or dash: the formatting would
 * only come straight back, so the digit beyond it goes instead. Null when
 * the key would erase a digit anyway (the field's own handling is right).
 */
export function eraseAcross(
  value: string,
  caret: number,
  direction: "back" | "forward",
): { raw: string; caret: number } | null {
  const isDigit = (index: number) => /\d/.test(value[index] ?? "") || (index === 0 && value[0] === "+");
  if (direction === "back") {
    if (caret === 0 || isDigit(caret - 1)) return null;
    let index = caret - 1;
    while (index >= 0 && !isDigit(index)) index -= 1;
    if (index < 0) return null;
    return { raw: value.slice(0, index) + value.slice(index + 1), caret: index };
  }
  if (caret >= value.length || isDigit(caret)) return null;
  let index = caret;
  while (index < value.length && !isDigit(index)) index += 1;
  if (index >= value.length) return null;
  return { raw: value.slice(0, index) + value.slice(index + 1), caret };
}

/**
 * A phone field's row as a save sends it. The country only means something
 * with a number beside it: an empty row's flag is pre-selected for typing into,
 * and saving drops the row anyway, so it mustn't count as an edit.
 */
export function phoneRowInput<Label, Country extends string>(row: {
  label: Label;
  value: string;
  country: Country;
}): { label: Label; value: string; country: Country | undefined } {
  return {
    label: row.label,
    value: row.value,
    country: row.value.trim() ? row.country || undefined : undefined,
  };
}

/**
 * A saved number back in its field: the way its country writes it at home
 * ("020 7946 0018"), with its country in the picker. "+1" numbers keep their
 * "+1" when it was written.
 */
export function phoneField(
  phone: { value: string; tel?: string; country?: string },
  fallback: CountryCode,
): { value: string; country: CountryCode } {
  const country = phone.country ? cleanPhoneCountry(phone.country) : fallback;
  const parsed = phone.tel ? parsePhoneNumberFromString(phone.tel) : undefined;
  if (!parsed) return { value: phone.value, country };
  const owner = parsed.country && served(parsed.country) ? parsed.country : country;
  if (parsed.countryCallingCode === "1" && phone.value.trim().startsWith("+")) {
    return { value: phone.value, country: owner };
  }
  return { value: typePhone(parsed.formatNational(), 0, owner).value, country: owner };
}

/**
 * A field's number when its country is picked: written with "+", it keeps
 * its digits without the old code; otherwise its digits are read again in
 * the new country.
 */
export function switchPhoneCountry(value: string, to: CountryCode): string {
  const trimmed = value.trim();
  let digits = trimmed;
  if (trimmed.startsWith("+")) {
    const parsed = parsePhoneNumberFromString(trimmed);
    digits = parsed
      ? parsed.country === to
        ? parsed.formatNational()
        : parsed.nationalNumber
      : trimmed.replace(/^\+\d{0,3}/, "");
  }
  return typePhone(digits, digits.length, to).value;
}

/**
 * A mobile number from this country as people type it there, for a
 * placeholder: "(201) 555-0123", "81234 56789". With its leading 0 only
 * where the country needs it to format at all ("07400 123456").
 */
export function phoneExample(country: CountryCode): string {
  const example = getExampleNumber(country, examples);
  if (!example) return "";
  const bare = typePhone(example.nationalNumber, 0, country).value;
  return /\D/.test(bare) ? bare : typePhone(example.formatNational(), 0, country).value;
}

/**
 * Why a number can't be saved, worded for the person typing it, or null when
 * it's a real number for its country (or for the code it starts with). The
 * studio shows it once the field is left; saving refuses the number with it,
 * so a number nobody can call never reaches a page.
 */
export function phoneProblem(value: string, country: CountryCode): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const { extension } = splitExtension(trimmed);
  if (extension !== null) {
    return extension
      ? `Extensions can't be saved yet. Remove “x${extension}” to save this number.`
      : "Extensions can't be saved yet. Remove the “x” to save this number.";
  }
  const parsed = parsePhoneNumberFromString(trimmed, country);
  if (parsed?.country && !served(parsed.country)) {
    return `Numbers from ${countryName(parsed.country)} can't be added.`;
  }
  if (parsed?.isValid()) return null;
  const owner = (parsed && ownerOf(parsed, country)) ?? country;
  switch (validatePhoneNumberLength(trimmed, country)) {
    case "NOT_A_NUMBER":
      return "Enter a phone number.";
    case "INVALID_COUNTRY":
      return "There's no country with that code. Check the digits after the +.";
    case "TOO_SHORT":
      return `Too short for a number ${inCountry(owner)}.`;
    case "TOO_LONG":
      return `Too long for a number ${inCountry(owner)}.`;
    case "INVALID_LENGTH":
      return `That's not the right length for a number ${inCountry(owner)}.`;
  }
  // The right length, but not a number in use: mostly an area code that doesn't exist.
  if (parsed?.countryCallingCode === "1") {
    const area = parsed.nationalNumber.slice(0, 3);
    return `Area code ${area} isn't in use. Check the number, or pick another country.`;
  }
  return `That isn't a number in use ${inCountry(owner)}. Check the number, or pick another country.`;
}

/**
 * How well a country matches a search in the studio's picker (0: not at
 * all): its name starting with the search, then a word of it ("guinea"),
 * then its code ("IN") or dial code ("91", "+91"), then the name containing
 * it. Loose letter-by-letter matches ("indi" in "Iceland") don't count.
 */
export function countrySearchScore(
  country: { name: string; code: string; dial: string },
  search: string,
): number {
  const query = search.trim().toLowerCase();
  if (!query) return 1;
  const name = country.name.toLowerCase();
  if (name.startsWith(query)) return 1;
  if (name.split(/[\s&().,-]+/).some((word) => word.startsWith(query))) return 0.9;
  if (query === country.code.toLowerCase()) return 0.85;
  const digits = query.replace(/^\+/, "");
  if (/^\d+$/.test(digits)) {
    const dial = country.dial.slice(1);
    if (dial === digits) return 0.8;
    if (dial.startsWith(digits)) return 0.6;
    return 0;
  }
  return name.includes(query) ? 0.3 : 0;
}

/**
 * A first guess at the creator's phone country, from the browser's languages
 * ("en-IN" → India). The studio starts new numbers with it.
 */
export function guessPhoneCountry(languages: readonly string[]): CountryCode {
  for (const language of languages) {
    const region = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})\b/i.exec(language)?.[1];
    if (region && served(region.toUpperCase())) return region.toUpperCase() as CountryCode;
  }
  return DEFAULT_PHONE_COUNTRY;
}
