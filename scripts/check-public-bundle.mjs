// @ts-check
/**
 * Run after `vite build` (CI does): keeps what a QR scan downloads light.
 *
 * Public pages (/l/<id>, /c/<id>) load the client entry and their route
 * chunks, plus everything those import up front. None of that may contain the
 * studio's heavy code: libphonenumber's data (about 30 KB gzipped) or the
 * country search list. It stays out today only because public modules import
 * from src/lib/page-view.ts rather than creations.ts; one stray import would
 * put it back on every scan without any other test noticing, so this does.
 *
 * Also checks that the files served from /flags and /emoji made it into the
 * build (scripts/static-assets.mjs).
 *
 *   node scripts/check-public-bundle.mjs [distDir]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const dist = process.argv[2] ?? join("dist", "client");
const assets = join(dist, "_app");

/** Text only the studio's code contains, and what it is. */
const STUDIO_ONLY = [
  ["country_calling_codes", "libphonenumber-js data (src/lib/phone.ts)"],
  ["cmdk-item", "the country search list (cmdk)"],
];

const failures = [];
const fail = (message) => failures.push(message);

if (!existsSync(assets)) {
  console.error(`[bundle] ${assets} doesn't exist: run the build first.`);
  process.exit(1);
}

const files = readdirSync(assets).filter((file) => file.endsWith(".js"));
const source = new Map(files.map((file) => [file, readFileSync(join(assets, file), "utf8")]));

/** The chunks a chunk loads up front (not the lazy `import("./…")` ones). */
function staticImports(file) {
  const text = source.get(file) ?? "";
  const found = new Set();
  for (const match of text.matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) found.add(match[1]);
  return [...found].filter((name) => source.has(name));
}

/** A chunk and everything it loads up front, recursively. */
function closure(starts) {
  const seen = new Set();
  const queue = [...starts];
  while (queue.length > 0) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    queue.push(...staticImports(file));
  }
  return seen;
}

const entry = files.filter((file) => source.get(file)?.includes("hydrateRoot"));
// TanStack names a route's chunk after its file: routes/l/$id.tsx and routes/c/$id.tsx → _id-*.js.
const publicRoutes = files.filter((file) => file.startsWith("_id-"));
if (entry.length === 0) fail("Couldn't find the client entry (no chunk calls hydrateRoot).");
if (publicRoutes.length === 0) fail("Couldn't find the public page chunks (_id-*.js).");

const loaded = closure([...entry, ...publicRoutes]);
for (const file of loaded) {
  for (const [marker, what] of STUDIO_ONLY) {
    if (source.get(file)?.includes(marker)) {
      fail(`${file} is loaded by public pages and contains ${what}. Import page helpers from src/lib/page-view.ts, not creations.ts or phone.ts.`);
    }
  }
}

for (const path of [join(dist, "flags", "US.svg"), join(dist, "emoji", "en", "data.json")]) {
  if (!existsSync(path)) fail(`${path} is missing: Vite's static-assets plugin didn't run.`);
}

const bytes = [...loaded].reduce((sum, file) => sum + gzipSync(source.get(file) ?? "").length, 0);
if (failures.length > 0) {
  for (const message of failures) console.error(`[bundle] ${message}`);
  process.exit(1);
}
console.log(
  `[bundle] Public pages load ${loaded.size} chunks, ${(bytes / 1024).toFixed(1)} KB gzipped, with no studio-only code. Flags and emoji are in the build.`,
);
