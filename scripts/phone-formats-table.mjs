// @ts-check
/**
 * Prints the country table in plans/phone-formats.md: for every country the
 * studio offers, how a mobile number is typed in its field and how the page
 * shows it, from the same data and code the app uses (libphonenumber-js and
 * src/lib/phone.ts). Run it after updating libphonenumber-js and paste the
 * output into the plan:
 *
 *   node --experimental-strip-types scripts/phone-formats-table.mjs
 */
import { PHONE_COUNTRIES, callingCode, formatPhone, phoneExample } from "../src/lib/phone.ts";

const names = new Intl.DisplayNames(["en"], { type: "region" });
const rows = PHONE_COUNTRIES.map((code) => {
  // Typed in the field with its flag picked, then shown as the page shows it.
  const typed = phoneExample(code);
  const shown = formatPhone(typed, code).display;
  return { name: names.of(code) ?? code, code, dial: callingCode(code), typed, shown };
}).sort((a, b) => a.name.localeCompare(b.name, "en"));

console.log("| Country | Code | Dial | Typed in the field | Shown on the page |");
console.log("|---|---|---|---|---|");
for (const row of rows) {
  console.log(`| ${row.name} | ${row.code} | ${row.dial} | ${row.typed} | ${row.shown} |`);
}
