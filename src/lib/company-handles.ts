/**
 * Mapping rules from a company's legal name ("Adobe Inc.", "Atmos Energy")
 * to the handles reserved for it ("adobe", "adobe-inc", "atmos-energy").
 * Pure, so the build script (scripts/protected-names/build.mjs) and the tests
 * share them. The rules, in order (plans/protected-names.md §2):
 *
 * 1. Clean up: repair PDF line breaks ("Colgate- Palmolive"), drop share
 *    classes ("(Class A)"), drop "(The)" but remember it, and move any other
 *    parenthesis to the front ("Lilly (Eli)" → "Eli Lilly").
 * 2. ASCII fold and lowercase ("Estée" → "estee").
 * 3. Apostrophes go ("McDonald's" → "mcdonalds").
 * 4. "&" between words is a word break, plus an "and" variant; inside a word
 *    it goes ("AT&T" → "att").
 * 5. Initials join ("C.H. Robinson", "D. R. Horton" → "ch", "dr").
 * 6. Other punctuation goes; spaces and hyphens become "-".
 * 7. Legal suffixes are stripped from the end: that's the bare handle. The
 *    qualified forms (as written, plus the short/long twin) and a "the-" form
 *    are reserved too.
 * 8. One descriptive suffix ("group", "holdings", "international", …) is
 *    stripped for a short form ("Meta Platforms" → "meta").
 *
 * Handles come back unfiltered: the caller drops the ones no username could
 * ever be (too long, too short).
 */

import { usernameKey } from "./username.ts";

/**
 * What two names are compared by: no separators, and the digits people swap
 * for look-alike letters folded back ("micr0soft", "goog1e").
 */
export function protectedKey(handle: string): string {
  return usernameKey(handle).replace(/0/g, "o").replace(/1/g, "l");
}

const LEGAL_SUFFIXES = new Set([
  "inc",
  "incorporated",
  "corp",
  "corporation",
  "co",
  "company",
  "companies",
  "plc",
  "ltd",
  "limited",
  "llc",
  "lp",
  "nv",
  "sa",
  "ag",
  "se",
]);

/** The other spelling of a legal suffix, reserved alongside the one written. */
const LEGAL_TWINS: Record<string, string> = {
  inc: "incorporated",
  incorporated: "inc",
  corp: "corporation",
  corporation: "corp",
  co: "company",
  company: "co",
  ltd: "limited",
  limited: "ltd",
};

const DESCRIPTIVE_SUFFIXES = new Set([
  "brands",
  "communications",
  "enterprises",
  "entertainment",
  "global",
  "group",
  "holdings",
  "industries",
  "international",
  "laboratories",
  "networks",
  "platforms",
  "resources",
  "services",
  "solutions",
  "systems",
  "technologies",
  "technology",
  "worldwide",
]);

export type CompanyHandles = {
  /** The legal name with legal suffixes stripped: what the company is called. */
  bare: string;
  /** Every reserved form, `bare` first, without duplicates. */
  handles: string[];
};

type Cleaned = { name: string; hadThe: boolean };

/** Step 1: tidy a legal name as printed in the source list. */
export function cleanLegalName(legalName: string): Cleaned {
  let name = legalName
    .replace(/(\w)- (\w)/g, "$1-$2")
    .replace(/\s*\(Class [A-Z]\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const hadThe = /\(the\)/i.test(name);
  name = name.replace(/\s*\(the\)/i, "");
  const moved = name.match(/^(.*?)\s*\(([^)]+)\)$/);
  if (moved) name = `${moved[2]} ${moved[1]}`;
  return { name: name.trim(), hadThe };
}

/** Steps 2–6 for one spelling of "&", as words. */
function words(name: string, ampersand: string): string[] {
  const text = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/\s+&\s+/g, ` ${ampersand} `)
    .replace(/&/g, "")
    .replace(/\b(?:[a-z]\.\s*){2,}/g, (initials) => `${initials.replace(/[.\s]/g, "")} `)
    .replace(/[^a-z0-9\s-]/g, " ");
  return text.split(/[\s-]+/).filter(Boolean);
}

/** Steps 7–8 for one list of words. */
function forms(all: string[], hadThe: boolean): { bare: string; handles: string[] } {
  const join = (list: string[]) => list.join("-");
  let end = all.length;
  while (end > 1 && LEGAL_SUFFIXES.has(all[end - 1])) end -= 1;
  // "KKR & Co." → "kkr and" once "co" goes: drop the dangling "and".
  while (end > 1 && all[end - 1] === "and") end -= 1;
  const base = all.slice(0, end);
  const handles = [join(base)];

  if (end < all.length) {
    const qualified = all.slice(0, all.length);
    handles.push(join(qualified));
    const last = qualified[qualified.length - 1];
    const twin = LEGAL_TWINS[last];
    if (twin) handles.push(join([...qualified.slice(0, -1), twin]));
  }

  if (base.length > 1 && DESCRIPTIVE_SUFFIXES.has(base[base.length - 1])) {
    let short = base.slice(0, -1);
    const stripped = base[base.length - 1];
    if (
      (stripped === "holdings" || stripped === "group") &&
      short.length > 1 &&
      (short[short.length - 1] === "group" || short[short.length - 1] === "holdings")
    ) {
      short = short.slice(0, -1);
    }
    handles.push(join(short));
  }

  if (hadThe) {
    for (const handle of [...handles]) handles.push(`the-${handle}`);
  }
  return { bare: join(base), handles };
}

/** The handles reserved for a company, from its legal name. */
export function companyHandles(legalName: string): CompanyHandles {
  const { name, hadThe } = cleanLegalName(legalName);
  const spaced = forms(words(name, " "), hadThe);
  const handles = [...spaced.handles];
  if (/\s&\s/.test(name)) handles.push(...forms(words(name, "and"), hadThe).handles);
  return { bare: spaced.bare, handles: [...new Set(handles)].filter(Boolean) };
}
