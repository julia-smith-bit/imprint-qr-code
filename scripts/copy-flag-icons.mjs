// @ts-check
/**
 * The studio's phone country picker shows each country's flag. Emoji flags
 * don't draw on Windows (it shows the letters), so the flags are small SVGs
 * from `country-flag-icons` (MIT), served by Identicuz itself like its fonts
 * and emoji data: opening the picker calls no third party, and no flag is in
 * the JavaScript bundle (each loads as an image when it scrolls into view).
 *
 * Copies the 3:2 flags into `public/flags/` before `dev` and `build` (npm
 * pre-scripts). The folder is generated, not committed.
 */
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve("country-flag-icons/package.json")), "3x2");
const target = join(root, "public", "flags");

mkdirSync(target, { recursive: true });
let count = 0;
for (const file of readdirSync(source)) {
  if (!/^[A-Z]{2}\.svg$/.test(file)) continue;
  copyFileSync(join(source, file), join(target, file));
  count += 1;
}
console.log(`[flags] ${count} → ${target}`);
