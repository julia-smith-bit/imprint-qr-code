// @ts-check
/**
 * Files Identicuz serves itself instead of loading from a third party, copied
 * into `public/` from npm packages (generated, not committed):
 *
 * - `public/emoji/en/`: the emoji picker's list (frimousse reads Emojibase;
 *   by default from a public CDN).
 * - `public/flags/`: country flags for the phone country picker and the
 *   badge on a contact page's numbers (country-flag-icons, MIT). Emoji flags
 *   don't draw on Windows, so these are small SVGs.
 *
 * vite.config.ts runs this whenever Vite starts (`vite dev`, `vite build`,
 * however they're launched: npm, wrangler, a CI step), so a build can't ship
 * without them. Run it by hand with `node scripts/static-assets.mjs`.
 */
import { copyFileSync, mkdirSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);

function packageDir(name) {
  return dirname(require.resolve(`${name}/package.json`));
}

/** Copies the emoji data and the flags into `<root>/public`. Returns what it wrote. */
export function copyStaticAssets(root) {
  const emojiTarget = join(root, "public", "emoji", "en");
  mkdirSync(emojiTarget, { recursive: true });
  const emojiSource = join(packageDir("emojibase-data"), "en");
  for (const file of ["data.json", "messages.json"]) {
    copyFileSync(join(emojiSource, file), join(emojiTarget, file));
  }

  const flagsTarget = join(root, "public", "flags");
  mkdirSync(flagsTarget, { recursive: true });
  const flagsSource = join(packageDir("country-flag-icons"), "3x2");
  let flags = 0;
  for (const file of readdirSync(flagsSource)) {
    if (!/^[A-Z]{2}\.svg$/.test(file)) continue;
    copyFileSync(join(flagsSource, file), join(flagsTarget, file));
    flags += 1;
  }
  return { emoji: emojiTarget, flags, flagsDir: flagsTarget };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const done = copyStaticAssets(join(dirname(fileURLToPath(import.meta.url)), ".."));
  console.log(`[static-assets] emoji → ${done.emoji}; ${done.flags} flags → ${done.flagsDir}`);
}
