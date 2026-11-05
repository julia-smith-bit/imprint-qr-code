/**
 * Phone numbers on contact pages, read and written with libphonenumber-js
 * (Google's libphonenumber data: every country's lengths, area codes and
 * groupings). See plans/phone-formats.md.
 *
 * - A number written with "+" is read by its own country code. One without
 *   is read in the page's phone country, so "98765 43210" on an Indian page
 *   is an Indian mobile, never a US-looking (987) 654-3210.
 * - North American numbers (+1: the US, Canada, the Caribbean) show the US
 *   way, "(567) 345-6789", with "+1 " in front when it was written.
 * - Every other number shows internationally, "+44 20 7946 0018": a page is
 *   scanned anywhere, and the country code is what lets a visitor abroad dial.
 * - A number the data says can't exist is left as written.
 *
 * Each number also gets its E.164 form ("+15673456789"), for `tel:` links and
 * saved contacts. Pure: the studio, saving (by a person or an agent) and
 * reading a page all use it.
 */
import {
  getCountries,
  getCountryCallingCode,
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";

export type { CountryCode };

/** Numbers without "+" are read as this when a page names no country. */
export const DEFAULT_PHONE_COUNTRY: CountryCode = "US";

/** Countries the app doesn't serve: not offered, and not accepted as a page's country. */
const UNSERVED: ReadonlySet<string> = new Set(["RU"]);

/** Every country a page's numbers can be read in. */
export const PHONE_COUNTRIES: readonly CountryCode[] = getCountries().filter(
  (country) => !UNSERVED.has(country),
);

/** A page's phone country from untrusted input, or the default. */
export function cleanPhoneCountry(value: unknown): CountryCode {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return isSupportedCountry(code) && !UNSERVED.has(code) ? code : DEFAULT_PHONE_COUNTRY;
}

/** "+91" for "IN". */
export function callingCode(country: CountryCode): string {
  return `+${getCountryCallingCode(country)}`;
}

/** A number as the page shows it, and as a phone dials it (null: couldn't tell). */
export type FormattedPhone = { display: string; tel: string | null };

/** Digits and the usual separators only: anything else ("ext. 12") is left alone. */
const PLAIN = /^\+?[\d\s().\-/]+$/;

export function formatPhone(value: string, country: CountryCode = DEFAULT_PHONE_COUNTRY): FormattedPhone {
  const trimmed = value.trim();
  const unchanged = { display: value, tel: null };
  if (!PLAIN.test(trimmed)) return unchanged;
  const parsed = parsePhoneNumberFromString(trimmed, country);
  if (!parsed || !parsed.isValid()) return unchanged;
  const tel = parsed.number;
  if (parsed.countryCallingCode === "1") {
    // "+1 …" or the long-distance "1 …": the country code was written, so it stays.
    const digits = trimmed.replace(/\D/g, "");
    const withCode = trimmed.startsWith("+") || (digits.length === 11 && digits[0] === "1");
    const national = parsed.formatNational();
    return { display: withCode ? `+1 ${national}` : national, tel };
  }
  return { display: parsed.formatInternational(), tel };
}

/**
 * A number when the page's country changes. One that was a real number in
 * the old country stays that number (it gains its "+" code); one that
 * wasn't is read in the new country ("98765 43210", US → India).
 */
export function rereadPhone(value: string, from: CountryCode, to: CountryCode): string {
  const before = formatPhone(value, from);
  return formatPhone(before.tel ?? value, to).display;
}

/**
 * A first guess at the creator's phone country, from the browser's languages
 * ("en-IN" → India). The studio offers it before anyone picks.
 */
export function guessPhoneCountry(languages: readonly string[]): CountryCode {
  for (const language of languages) {
    const region = /^[a-z]{2,3}(?:-[a-z]{4})?-([a-z]{2})\b/i.exec(language)?.[1];
    if (region) {
      const code = region.toUpperCase();
      if (isSupportedCountry(code) && !UNSERVED.has(code)) return code;
    }
  }
  return DEFAULT_PHONE_COUNTRY;
}
