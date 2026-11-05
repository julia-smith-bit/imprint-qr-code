/**
 * Country names in English, from the platform's own data (Intl), with
 * nothing else imported: public pages, the studio and the phone messages
 * all use it, and none of them should pull the phone library in for a name.
 */

let names: Intl.DisplayNames | null = null;

/** "India" for "IN"; the code itself if the platform has no name for it. */
export function countryName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Names read with "the" in a sentence ("in the United States", "in the Bahamas"). */
const WITH_THE = /^(United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Comoros)\b|(Islands|Republic|Emirates)$/;

/** "in India", "in the United States": for messages about a number's country. */
export function inCountry(code: string): string {
  const name = countryName(code);
  return WITH_THE.test(name) ? `in the ${name}` : `in ${name}`;
}
