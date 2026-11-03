/**
 * Protected company names (plans/protected-names.md): the S&P 500, their
 * brands, and a curated list beyond the index. Nobody may pick one; a company
 * that proves it is that company can be granted it.
 *
 * Server only: the list is large, so the client never loads it, and the
 * studio learns about a match from `checkUsername`.
 */
import { protectedKey } from "./company-handles.ts";
import { PROTECTED_COMPANIES, type ProtectedCompany } from "./protected-names.data.ts";

/** Words that make a protected name read as the company's own account. */
const ROLE_SUFFIXES = [
  "official",
  "support",
  "help",
  "care",
  "team",
  "hq",
  "global",
  "us",
  "usa",
  "uk",
  "inc",
  "corp",
  "news",
  "jobs",
  "careers",
  "store",
  "shop",
  "app",
  "login",
  "account",
  "security",
  "billing",
  "pay",
  "admin",
  "verify",
  "press",
  "ir",
];
const ROLE_PREFIXES = ["real", "the", "official", "team", "get", "my", "ask", "contact"];
/** Below this, "<key><role>" is too likely an unrelated word ("dow" + "news"). */
const CLOSE_MIN = 4;

export type ProtectedMatch = {
  company: Pick<ProtectedCompany, "key" | "name" | "primary">;
  /** "exact": the company's own handle. "close": a handle plus a role word. */
  kind: "exact" | "close";
  /** The company's spelling of the matched handle ("atmos-energy" for "atmos_energy"). */
  handle: string;
};

let index: Map<string, ProtectedCompany[]> | null = null;

function companiesByKey(): Map<string, ProtectedCompany[]> {
  if (index) return index;
  index = new Map();
  for (const company of PROTECTED_COMPANIES) {
    for (const handle of company.handles) {
      const key = protectedKey(handle);
      const list = index.get(key) ?? [];
      if (!list.includes(company)) list.push(company);
      index.set(key, list);
    }
  }
  return index;
}

function closeMatch(key: string): ProtectedCompany | null {
  const companies = companiesByKey();
  const stems = [key];
  for (const prefix of ROLE_PREFIXES) {
    if (key.startsWith(prefix)) stems.push(key.slice(prefix.length));
  }
  for (const stem of stems) {
    if (stem !== key && stem.length >= CLOSE_MIN && companies.has(stem)) {
      return companies.get(stem)![0];
    }
    for (const suffix of ROLE_SUFFIXES) {
      if (!stem.endsWith(suffix)) continue;
      const base = stem.slice(0, -suffix.length);
      if (base.length >= CLOSE_MIN && companies.has(base)) return companies.get(base)![0];
    }
  }
  return null;
}

function summary(company: ProtectedCompany): ProtectedMatch["company"] {
  return { key: company.key, name: company.name, primary: company.primary };
}

/** The protected company a normalized username belongs to or poses as, if any. */
export function protectedMatch(normalized: string): ProtectedMatch | null {
  const key = protectedKey(normalized);
  const exact = companiesByKey().get(key);
  if (exact) {
    const handle = exact[0].handles.find((candidate) => protectedKey(candidate) === key)!;
    return { company: summary(exact[0]), kind: "exact", handle };
  }
  const close = closeMatch(key);
  return close ? { company: summary(close), kind: "close", handle: close.primary } : null;
}

/** The companies a handle is reserved for (shared aliases name several). */
export function companiesForHandle(normalized: string): readonly ProtectedCompany[] {
  return companiesByKey().get(protectedKey(normalized)) ?? [];
}

export function protectedCompany(key: string): ProtectedCompany | null {
  return PROTECTED_COMPANIES.find((company) => company.key === key) ?? null;
}

/** The message for a protected name, worded for the person picking it. */
export function protectedProblem(match: ProtectedMatch, normalized: string): string {
  const name = match.company.name;
  return match.kind === "exact"
    ? `@${normalized} is reserved for ${name}${name.endsWith(".") ? "" : "."}`
    : `That's too close to ${match.company.name}'s name, which is protected. Try another.`;
}
