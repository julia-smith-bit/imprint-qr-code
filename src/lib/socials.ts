import { EMAIL_PATTERN, normalizeLinkUrl } from "./addresses.ts";

/**
 * Social profiles on a page (the icon row). A profile is stored as a
 * platform and a checked handle; the address is always built here from the
 * platform's own template, so a profile can't point anywhere else. Pasting a
 * full profile address works when its host belongs to the platform.
 * Pure: shared by the studio, the server and the public pages.
 */

type HandleRule = {
  kind: "handle";
  name: string;
  /** Hosts a pasted address may come from (without www.). */
  hosts: readonly string[];
  pattern: RegExp;
  url: (handle: string) => string;
  /** Pull the handle out of a pasted address's path (default: first segment). */
  fromPath?: (segments: string[]) => string | undefined;
  /** Sub-domain platforms (name.substack.com): the handle is the sub-domain. */
  subdomain?: string;
  placeholder: string;
};

type UrlRule = {
  kind: "url";
  name: string;
  /** Allowed hosts; empty means any web address (Website). */
  hosts: readonly string[];
  placeholder: string;
};

type EmailRule = { kind: "email"; name: string; placeholder: string };

type Rule = HandleRule | UrlRule | EmailRule;

const afterSegment =
  (marker: string) =>
  (segments: string[]): string | undefined => {
    const index = segments.indexOf(marker);
    return index >= 0 ? segments[index + 1] : undefined;
  };

export const SOCIAL_RULES = {
  instagram: {
    kind: "handle",
    name: "Instagram",
    hosts: ["instagram.com"],
    pattern: /^[A-Za-z0-9._]{1,30}$/,
    url: (h) => `https://www.instagram.com/${h}/`,
    placeholder: "yourname",
  },
  tiktok: {
    kind: "handle",
    name: "TikTok",
    hosts: ["tiktok.com"],
    pattern: /^[A-Za-z0-9._]{2,24}$/,
    url: (h) => `https://www.tiktok.com/@${h}`,
    placeholder: "yourname",
  },
  youtube: {
    kind: "handle",
    name: "YouTube",
    hosts: ["youtube.com"],
    pattern: /^[A-Za-z0-9._-]{3,30}$/,
    url: (h) => `https://www.youtube.com/@${h}`,
    placeholder: "yourchannel",
  },
  x: {
    kind: "handle",
    name: "X",
    hosts: ["x.com", "twitter.com"],
    pattern: /^[A-Za-z0-9_]{1,15}$/,
    url: (h) => `https://x.com/${h}`,
    placeholder: "yourname",
  },
  threads: {
    kind: "handle",
    name: "Threads",
    hosts: ["threads.net", "threads.com"],
    pattern: /^[A-Za-z0-9._]{1,30}$/,
    url: (h) => `https://www.threads.net/@${h}`,
    placeholder: "yourname",
  },
  facebook: {
    kind: "handle",
    name: "Facebook",
    hosts: ["facebook.com", "fb.com"],
    pattern: /^[A-Za-z0-9.]{5,50}$/,
    url: (h) => `https://www.facebook.com/${h}`,
    placeholder: "yourpage",
  },
  linkedin: {
    kind: "handle",
    name: "LinkedIn",
    hosts: ["linkedin.com"],
    pattern: /^[A-Za-z0-9-]{3,100}$/,
    url: (h) => `https://www.linkedin.com/in/${h}`,
    fromPath: afterSegment("in"),
    placeholder: "your-name",
  },
  github: {
    kind: "handle",
    name: "GitHub",
    hosts: ["github.com"],
    pattern: /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/,
    url: (h) => `https://github.com/${h}`,
    placeholder: "yourname",
  },
  twitch: {
    kind: "handle",
    name: "Twitch",
    hosts: ["twitch.tv"],
    pattern: /^[A-Za-z0-9_]{4,25}$/,
    url: (h) => `https://www.twitch.tv/${h}`,
    placeholder: "yourchannel",
  },
  pinterest: {
    kind: "handle",
    name: "Pinterest",
    hosts: ["pinterest.com"],
    pattern: /^[A-Za-z0-9_]{3,30}$/,
    url: (h) => `https://www.pinterest.com/${h}/`,
    placeholder: "yourname",
  },
  behance: {
    kind: "handle",
    name: "Behance",
    hosts: ["behance.net"],
    pattern: /^[A-Za-z0-9_-]{3,40}$/,
    url: (h) => `https://www.behance.net/${h}`,
    placeholder: "yourname",
  },
  dribbble: {
    kind: "handle",
    name: "Dribbble",
    hosts: ["dribbble.com"],
    pattern: /^[A-Za-z0-9_-]{2,40}$/,
    url: (h) => `https://dribbble.com/${h}`,
    placeholder: "yourname",
  },
  snapchat: {
    kind: "handle",
    name: "Snapchat",
    hosts: ["snapchat.com"],
    pattern: /^[A-Za-z0-9._-]{3,15}$/,
    url: (h) => `https://www.snapchat.com/add/${h}`,
    fromPath: afterSegment("add"),
    placeholder: "yourname",
  },
  soundcloud: {
    kind: "handle",
    name: "SoundCloud",
    hosts: ["soundcloud.com"],
    pattern: /^[A-Za-z0-9_-]{3,40}$/,
    url: (h) => `https://soundcloud.com/${h}`,
    placeholder: "yourname",
  },
  bandcamp: {
    kind: "handle",
    name: "Bandcamp",
    hosts: [],
    subdomain: "bandcamp.com",
    pattern: /^[A-Za-z0-9-]{2,40}$/,
    url: (h) => `https://${h.toLowerCase()}.bandcamp.com/`,
    placeholder: "yourband",
  },
  substack: {
    kind: "handle",
    name: "Substack",
    hosts: [],
    subdomain: "substack.com",
    pattern: /^[A-Za-z0-9-]{2,40}$/,
    url: (h) => `https://${h.toLowerCase()}.substack.com/`,
    placeholder: "yourpublication",
  },
  spotify: {
    kind: "url",
    name: "Spotify",
    hosts: ["open.spotify.com"],
    placeholder: "open.spotify.com/artist/…",
  },
  telegram: {
    kind: "handle",
    name: "Telegram",
    hosts: ["t.me", "telegram.me"],
    pattern: /^[A-Za-z0-9_]{5,32}$/,
    url: (h) => `https://t.me/${h}`,
    placeholder: "yourname",
  },
  whatsapp: {
    kind: "handle",
    name: "WhatsApp",
    hosts: ["wa.me"],
    pattern: /^\d{7,15}$/,
    url: (h) => `https://wa.me/${h}`,
    placeholder: "+1 416 555 0100",
  },
  email: { kind: "email", name: "Email", placeholder: "you@example.com" },
  website: { kind: "url", name: "Website", hosts: [], placeholder: "example.com" },
} as const satisfies Record<string, Rule>;

export type SocialPlatform = keyof typeof SOCIAL_RULES;
export const SOCIAL_PLATFORMS = Object.keys(SOCIAL_RULES) as SocialPlatform[];

/** One profile as stored: `value` is the checked handle (or address, or email). */
export type SocialProfile = { id: string; platform: SocialPlatform; value: string };

export function isSocialPlatform(value: unknown): value is SocialPlatform {
  return typeof value === "string" && Object.hasOwn(SOCIAL_RULES, value);
}

export function socialName(platform: SocialPlatform): string {
  return SOCIAL_RULES[platform].name;
}

const SOCIAL_VALUE_MAX = 200;

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
}

function parseAddress(input: string): URL | null {
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(input) ? input : `https://${input}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * What a creator typed (a handle, @handle, or a full profile address) into
 * the stored value for `platform`, or null when it isn't one.
 */
export function parseSocialInput(platform: SocialPlatform, input: string): string | null {
  const raw = input.trim().slice(0, SOCIAL_VALUE_MAX);
  if (!raw) return null;
  const rule: Rule = SOCIAL_RULES[platform];

  if (rule.kind === "email") {
    const email = raw.replace(/^mailto:/i, "");
    return EMAIL_PATTERN.test(email) && email.length <= 120 ? email : null;
  }

  if (rule.kind === "url") {
    const url = normalizeLinkUrl(raw);
    if (!url) return null;
    if (rule.hosts.length === 0) return url;
    return rule.hosts.includes(hostOf(new URL(url))) ? url : null;
  }

  const bare = raw.replace(/^@/, "");
  let handle: string | undefined = bare;
  const looksLikeAddress = bare.includes("/") || (bare.includes(".") && !rule.pattern.test(bare));
  if (looksLikeAddress) {
    const url = parseAddress(raw);
    if (!url) return null;
    const host = hostOf(url);
    if (rule.subdomain) {
      if (!host.endsWith(`.${rule.subdomain}`)) return null;
      handle = host.slice(0, -(rule.subdomain.length + 1));
    } else {
      if (!rule.hosts.includes(host)) return null;
      const segments = url.pathname.split("/").filter(Boolean);
      handle = rule.fromPath ? rule.fromPath(segments) : segments[0];
    }
  }
  if (!handle) return null;
  handle = handle.replace(/^@/, "");
  if (platform === "whatsapp") handle = handle.replace(/[\s()+.-]/g, "");
  return rule.pattern.test(handle) ? handle : null;
}

/** The profile's address, always built from the platform's template. */
export function socialUrl(profile: Pick<SocialProfile, "platform" | "value">): string {
  const rule: Rule = SOCIAL_RULES[profile.platform];
  if (rule.kind === "email") return `mailto:${profile.value}`;
  if (rule.kind === "url") return profile.value;
  return rule.url(profile.value);
}

/** How the profile reads on the page (for screen readers and tooltips). */
export function socialLabel(profile: Pick<SocialProfile, "platform" | "value">): string {
  const rule: Rule = SOCIAL_RULES[profile.platform];
  if (rule.kind === "handle" && profile.platform !== "whatsapp") {
    return `${rule.name}: @${profile.value}`;
  }
  return rule.name;
}

export type SocialsSanitize =
  { state: "ok"; socials: SocialProfile[] } | { state: "invalid"; error: string };

const ID = /^[a-z0-9]{8}$/;

/**
 * Untrusted profiles into stored ones. Empty rows are skipped; a row with a
 * value that isn't a valid profile is an error (shown to the creator). Ids
 * are kept when well-formed and unique, otherwise `newId` makes one.
 */
export function sanitizeSocials(input: unknown, max: number, newId: () => string): SocialsSanitize {
  const rows = Array.isArray(input) ? input : [];
  const socials: SocialProfile[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const item = (row ?? {}) as { id?: unknown; platform?: unknown; value?: unknown };
    if (!isSocialPlatform(item.platform)) continue;
    const typed = String(item.value ?? "").trim();
    if (!typed) continue;
    const value = parseSocialInput(item.platform, typed);
    if (!value) {
      return {
        state: "invalid",
        error: `Check the ${socialName(item.platform)} profile: use a username or its address.`,
      };
    }
    let id = typeof item.id === "string" && ID.test(item.id) ? item.id : newId();
    while (seen.has(id)) id = newId();
    seen.add(id);
    socials.push({ id, platform: item.platform, value });
    if (socials.length > max) {
      return { state: "invalid", error: `Use at most ${max} social profiles.` };
    }
  }
  return { state: "ok", socials };
}

/** Stored profiles back from JSON, re-checked; anything odd is dropped. */
export function parseSocials(value: unknown, max: number): SocialProfile[] {
  const rows = Array.isArray(value) ? value : [];
  const socials: SocialProfile[] = [];
  for (const row of rows) {
    const item = (row ?? {}) as { id?: unknown; platform?: unknown; value?: unknown };
    if (!isSocialPlatform(item.platform) || typeof item.id !== "string" || !ID.test(item.id)) {
      continue;
    }
    const value = parseSocialInput(item.platform, String(item.value ?? ""));
    if (value) socials.push({ id: item.id, platform: item.platform, value });
    if (socials.length >= max) break;
  }
  return socials;
}
