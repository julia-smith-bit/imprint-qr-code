// @ts-check
/**
 * The emoji picker (frimousse) loads its emoji list from Emojibase. By
 * default that comes from a public CDN; Identicuz serves its own copy instead
 * (like its fonts), so opening the picker doesn't call a third party.
 *
 * Copies the English data from `emojibase-data` into `public/emoji/en/`
 * before `dev` and `build` (npm pre-scripts). The folder is generated, not
 * committed. The picker keeps the list cached and checks it by ETag.
 */
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const source = join(dirname(require.resolve("emojibase-data/package.json")), "en");
const target = join(root, "public", "emoji", "en");

mkdirSync(target, { recursive: true });
for (const file of ["data.json", "messages.json"]) {
  copyFileSync(join(source, file), join(target, file));
}
console.log(`[emoji] ${target}`);
