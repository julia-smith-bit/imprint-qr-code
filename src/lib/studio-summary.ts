/**
 * One-line summaries for the studio's folded sections and cards ("Breakfast
 * menu · example.com", "7 links · 2 headers"). Pure, so a folded card says
 * exactly what an open one holds, and a problem is never hidden by folding.
 */
import { normalizeLinkUrl } from "./addresses.ts";
import { shortLabel } from "./reorder.ts";
import { SOCIAL_RULES, parseSocialInput, socialName, type SocialPlatform } from "./socials.ts";

export type LinkLike = { label: string; url: string };
export type ItemLike = LinkLike & { type: "link" | "header" | "text"; text: string };
export type SocialLike = { platform: SocialPlatform; value: string };

/** "example.com" for an address, without www.; null when it isn't one. */
export function hostOf(value: string): string | null {
  const url = normalizeLinkUrl(value);
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * What stops a link from showing on the page. An empty row is not a problem
 * (it is simply left off); a half-filled one is.
 */
export function linkProblem(row: LinkLike): string | null {
  const label = row.label.trim();
  const url = row.url.trim();
  if (!label && !url) return null;
  if (!url) return "Needs an address";
  if (!hostOf(url)) return "Check the address";
  if (!label) return "Needs a label";
  return null;
}

export function linkSummary(row: LinkLike): string {
  const label = shortLabel(row.label, 32);
  const host = hostOf(row.url);
  if (label && host) return `${label} · ${host}`;
  return label || host || "Empty";
}

export function itemProblem(row: ItemLike): string | null {
  return row.type === "link" ? linkProblem(row) : null;
}

export function itemSummary(row: ItemLike): string {
  if (row.type === "link") return linkSummary(row);
  return shortLabel(row.text, 40) || "Empty";
}

export function socialProblem(row: SocialLike): string | null {
  if (!row.value.trim() || parseSocialInput(row.platform, row.value) !== null) return null;
  const kind = SOCIAL_RULES[row.platform].kind;
  return kind === "handle" ? "Check the username" : "Check the address";
}

export function socialSummary(row: SocialLike): string {
  const value = row.value.trim();
  return value ? `${socialName(row.platform)} · ${shortLabel(value, 28)}` : socialName(row.platform);
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "3 links · 1 header · 1 text"; "No links yet" when nothing is filled in. */
export function itemsSummary(rows: readonly ItemLike[]): string {
  const filled = rows.filter((row) =>
    row.type === "link" ? row.label.trim() || row.url.trim() : row.text.trim(),
  );
  const links = filled.filter((row) => row.type === "link").length;
  const headers = filled.filter((row) => row.type === "header").length;
  const texts = filled.filter((row) => row.type === "text").length;
  const parts = [
    links ? count(links, "link", "links") : null,
    headers ? count(headers, "header", "headers") : null,
    texts ? count(texts, "text", "texts") : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No links yet";
}

/** "Instagram, TikTok and Email"; "None yet" when there are none. */
export function socialsSummary(rows: readonly SocialLike[]): string {
  const names = rows.filter((row) => row.value.trim()).map((row) => socialName(row.platform));
  if (names.length === 0) return "None yet";
  if (names.length <= 3) {
    return names.length === 1
      ? (names[0] as string)
      : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
}

/** "1 needs attention" / "2 need attention", or null. */
export function problemsSummary(problems: number): string | null {
  if (problems <= 0) return null;
  return `${problems} ${problems === 1 ? "needs" : "need"} attention`;
}
