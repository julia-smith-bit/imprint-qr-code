#!/usr/bin/env node
/**
 * Builds the protected company names (plans/protected-names.md) from
 * data/protected-names/: the S&P 500 list (sp500.csv, from the PDF in plans/),
 * curated brand additions (brands.json) and names beyond the index
 * (extras.json). Writes src/lib/protected-names.data.ts and a review report,
 * data/protected-names/review.md.
 *
 *   npm run build:protected-names           write both
 *   npm run build:protected-names -- --check  fail if either is stale
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { companyHandles, protectedKey } from "../../src/lib/company-handles.ts";
import { isStoredUsernameShape, usernameProblem } from "../../src/lib/username.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dataDir = join(root, "data", "protected-names");
const outFile = join(root, "src", "lib", "protected-names.data.ts");
const reportFile = join(dataDir, "review.md");

/** One CSV line, with "quoted, fields". */
function csvFields(line) {
  const fields = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') {
      current += '"';
      i += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

const errors = [];
const dropped = [];

/** Keep the handles a username could ever be; note the rest. */
function keepStorable(key, handles) {
  const kept = [];
  for (const handle of handles) {
    if (isStoredUsernameShape(handle)) kept.push(handle);
    else dropped.push(`${key}: ${handle}`);
  }
  return kept;
}

// ---------- S&P 500

const brands = JSON.parse(readFileSync(join(dataDir, "brands.json"), "utf8"));
const [header, ...lines] = readFileSync(join(dataDir, "sp500.csv"), "utf8")
  .trim()
  .split(/\r?\n/);
if (header !== "ticker,cik,name,sector") errors.push(`sp500.csv: unexpected header "${header}"`);

const byCik = new Map();
for (const line of lines) {
  const [ticker, cik, name] = csvFields(line);
  if (!byCik.has(cik)) byCik.set(cik, { ticker, name, tickers: [] });
  byCik.get(cik).tickers.push(ticker);
}

const companies = [];
const firstTickers = new Set();
for (const row of byCik.values()) {
  firstTickers.add(row.ticker);
  for (const ticker of row.tickers.slice(1)) {
    if (brands[ticker]) errors.push(`brands.json: key ${ticker} as ${row.ticker} (${row.name})`);
  }
  const brand = brands[row.ticker] ?? {};
  const key = `sp500:${row.ticker.toLowerCase()}`;
  for (const alias of brand.aliases ?? []) {
    if (!isStoredUsernameShape(alias)) {
      errors.push(`brands.json ${row.ticker}: alias "${alias}" can't be a username`);
    }
  }
  const derived = companyHandles(row.name);
  const primary = brand.primary ?? derived.bare;
  if (!isStoredUsernameShape(primary)) {
    errors.push(`${row.ticker} ${row.name}: "${primary}" can't be a username; set a primary`);
  }
  const drop = new Set(brand.drop ?? []);
  const all = [primary, ...derived.handles, ...(brand.aliases ?? [])];
  companies.push({
    key,
    name: row.name.replace(/\s*\(Class [A-Z]\)/gi, ""),
    source: "sp500",
    primary,
    handles: keepStorable(key, [...new Set(all)].filter((handle) => !drop.has(handle))),
    domains: brand.domains ?? [],
  });
}
for (const ticker of Object.keys(brands)) {
  if (ticker !== "$comment" && !firstTickers.has(ticker)) {
    errors.push(`brands.json: ${ticker} isn't a first ticker in sp500.csv`);
  }
}

// ---------- extras

for (const extra of JSON.parse(readFileSync(join(dataDir, "extras.json"), "utf8")).companies) {
  const key = `extra:${extra.handles[0]}`;
  for (const handle of extra.handles) {
    if (!isStoredUsernameShape(handle)) {
      errors.push(`extras.json ${extra.name}: "${handle}" can't be a username`);
    }
  }
  companies.push({
    key,
    name: extra.name,
    source: "extra",
    primary: extra.handles[0],
    handles: keepStorable(key, extra.handles),
    domains: extra.domains ?? [],
  });
}

const keys = new Set();
for (const company of companies) {
  if (keys.has(company.key)) errors.push(`duplicate company key ${company.key}`);
  keys.add(company.key);
}

// ---------- checks for the review report

const owners = new Map();
for (const company of companies) {
  for (const handle of company.handles) {
    const key = protectedKey(handle);
    const list = owners.get(key) ?? new Set();
    list.add(company.key);
    owners.set(key, list);
  }
}
const shared = [...owners]
  .filter(([, list]) => list.size > 1)
  .sort(([a], [b]) => a.localeCompare(b));
const reserved = [];
const grantOnly = [];
for (const company of companies) {
  for (const handle of company.handles) {
    const problem = usernameProblem(handle);
    if (problem?.includes("reserved")) reserved.push(`${handle} (${company.name})`);
    else if (problem) grantOnly.push(`${handle} (${company.name})`);
  }
}
const sp500 = companies.filter((company) => company.source === "sp500");
const noDomains = companies.filter((company) => company.domains.length === 0);
const handleCount = companies.reduce((sum, company) => sum + company.handles.length, 0);
if (sp500.length !== 500) errors.push(`expected 500 S&P 500 companies, found ${sp500.length}`);

if (errors.length) {
  console.error(errors.map((error) => `✗ ${error}`).join("\n"));
  process.exit(1);
}

// ---------- outputs

const generated = `// Generated by scripts/protected-names/build.mjs from data/protected-names/.
// Do not edit: change the data and run \`npm run build:protected-names\`.

export type ProtectedCompany = {
  /** Stable id: "sp500:<first ticker>" or "extra:<primary>". */
  key: string;
  name: string;
  source: "sp500" | "extra";
  /** The handle offered first when the company claims its name. */
  primary: string;
  /** Every reserved handle, primary included. */
  handles: readonly string[];
  /** Official domains we know of. A reviewer still confirms each claim's domain. */
  domains: readonly string[];
};

export const PROTECTED_COMPANIES: readonly ProtectedCompany[] = [
${companies.map((company) => `  ${JSON.stringify(company)},`).join("\n")}
];
`;

const bullets = (items) => (items.length ? items.map((item) => `- ${item}`).join("\n") : "- none");
const report = `# Protected names: review report

Generated by \`scripts/protected-names/build.mjs\`. Read it after changing the data.

- **${sp500.length}** S&P 500 companies (${lines.length} rows, dual share classes merged) and **${companies.length - sp500.length}** extras
- **${handleCount}** reserved handles

## Shared handles (the reviewer decides who gets one)
${bullets(shared.map(([key, list]) => `\`${key}\`: ${[...list].join(", ")}`))}

## Already reserved for the app (never granted)
${bullets(reserved)}

## Grant only (nobody can pick these: too short, or they start with a digit)
${bullets(grantOnly)}

## Dropped (too long to be a username, so nobody can take them anyway)
${bullets(dropped)}

## No known domain (${noDomains.length}; the reviewer confirms one from SEC filings or the official site)
${noDomains.map((company) => company.key).join(", ") || "none"}
`;

if (process.argv.includes("--check")) {
  const stale = [];
  for (const [file, content] of [
    [outFile, generated],
    [reportFile, report],
  ]) {
    let current = "";
    try {
      current = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    } catch {
      // A missing file is stale too.
    }
    if (current !== content) stale.push(file);
  }
  if (stale.length) {
    console.error(`✗ Stale: ${stale.join(", ")}. Run npm run build:protected-names.`);
    process.exit(1);
  }
  console.log(`✓ Protected names are current (${companies.length} companies, ${handleCount} handles).`);
} else {
  writeFileSync(outFile, generated);
  writeFileSync(reportFile, report);
  console.log(`Wrote ${companies.length} companies and ${handleCount} handles, plus the review report.`);
}
