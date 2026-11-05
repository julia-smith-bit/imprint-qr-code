/**
 * Protected company names (plans/protected-names.md): the S&P 500, their
 * brands, and a curated list beyond the index. Nobody may pick one; a company
 * that proves it is that company can be granted it.
 *
 * Server only: the list is large, so the client never loads it, and the
 * studio learns about a match from `checkUsername`.
 */
import { protectedKey } from "./company-handles.ts";
import { usernameKey } from "./username.ts";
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

/** Role words stacked on one name, at most ("the-real-nike-official-store"). */
const ROLE_DEPTH = 4;

/**
 * A company name under any stack of role words: each prefix and suffix is
 * peeled off in turn ("nike-official-store" → "nikeofficial" → "nike"), and
 * every stem of CLOSE_MIN or more is looked up.
 */
function closeMatch(key: string): ProtectedCompany | null {
  const companies = companiesByKey();
  let stems = [key];
  const seen = new Set(stems);
  for (let depth = 0; depth < ROLE_DEPTH && stems.length > 0; depth += 1) {
    const next: string[] = [];
    for (const stem of stems) {
      const peeled = [
        ...ROLE_PREFIXES.filter((prefix) => stem.startsWith(prefix)).map((prefix) =>
          stem.slice(prefix.length),
        ),
        ...ROLE_SUFFIXES.filter((suffix) => stem.endsWith(suffix)).map((suffix) =>
          stem.slice(0, -suffix.length),
        ),
      ];
      for (const base of peeled) {
        if (base.length < CLOSE_MIN || seen.has(base)) continue;
        if (companies.has(base)) return companies.get(base)![0];
        seen.add(base);
        next.push(base);
      }
    }
    stems = next;
  }
  return null;
}

/**
 * The keys a name is looked up by: protectedKey folds "1" to "l" ("goog1e"),
 * and a second key reads it as "i" ("n1ke", "m1crosoft"), the other letter
 * it stands in for. Not in protectedKey itself: the build keys the data by it.
 */
function lookupKeys(normalized: string): string[] {
  const key = protectedKey(normalized);
  const asI = usernameKey(normalized).replace(/0/g, "o").replace(/1/g, "i");
  return asI === key ? [key] : [key, asI];
}

function summary(company: ProtectedCompany): ProtectedMatch["company"] {
  return { key: company.key, name: company.name, primary: company.primary };
}

/** The protected company a normalized username belongs to or poses as, if any. */
export function protectedMatch(normalized: string): ProtectedMatch | null {
  const keys = lookupKeys(normalized);
  for (const key of keys) {
    const exact = companiesByKey().get(key);
    if (exact) {
      const handle = exact[0].handles.find((candidate) => protectedKey(candidate) === key)!;
      return { company: summary(exact[0]), kind: "exact", handle };
    }
  }
  for (const key of keys) {
    const close = closeMatch(key);
    if (close) return { company: summary(close), kind: "close", handle: close.primary };
  }
  return null;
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
