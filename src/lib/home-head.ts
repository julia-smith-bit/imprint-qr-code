/**
 * What /@name and /h/<code> put in the page head, and which query parameters
 * they keep. Pure, so tests run it directly.
 */
import { NOINDEX } from "./page-meta.ts";

/** The QR marker and campaign tags: all a redirect to the stored spelling carries over. */
const KEPT = ["s", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"] as const;

export type TrackingSearch = Partial<Record<(typeof KEPT)[number], string>>;

/**
 * Only the parameters above, as short strings. The redirect is built from
 * these and the checked username, never from what was typed, so it can't be
 * turned into an open redirect.
 */
export function trackingSearch(search: Record<string, unknown>): TrackingSearch {
  const kept: TrackingSearch = {};
  for (const key of KEPT) {
    const value = search[key];
    if (typeof value === "string" && value.length > 0 && value.length <= 100) kept[key] = value;
  }
  return kept;
}

/** "/@name?s=q&utm_source=…": the address a redirect sends to, from checked parts only. */
export function homeHref(username: string, search: TrackingSearch): string {
  const query = new URLSearchParams(trackingSearch(search)).toString();
  return `/@${encodeURIComponent(username)}${query ? `?${query}` : ""}`;
}

export type HomeHeadInput = {
  title: string;
  bio: string;
  username: string | null;
  canonical: string | null;
  indexable: boolean;
  verifiedOrg: string | null;
  /** Add ProfilePage structured data (the /@name page itself). */
  profile: boolean;
};

/** JSON for a <script> element: "<" escaped, so no value can close the tag. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

export function homeHead(input: HomeHeadInput) {
  const name = input.title || (input.username ? `@${input.username}` : "Links");
  const title = `${name} · Identicuz`;
  const description =
    input.bio.replace(/\s+/g, " ").slice(0, 160) ||
    (input.username ? `@${input.username} on Identicuz.` : "A page of links on Identicuz.");
  const indexed = input.indexable && Boolean(input.canonical);
  const meta = [
    { title },
    ...(indexed ? [] : [NOINDEX]),
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "profile" },
    ...(input.canonical ? [{ property: "og:url", content: input.canonical }] : []),
  ];
  const links = indexed && input.canonical ? [{ rel: "canonical", href: input.canonical }] : [];
  const scripts =
    indexed && input.profile && input.canonical
      ? [
          {
            type: "application/ld+json",
            children: scriptJson({
              "@context": "https://schema.org",
              "@type": "ProfilePage",
              url: input.canonical,
              mainEntity: {
                "@type": input.verifiedOrg ? "Organization" : "Person",
                name: input.verifiedOrg ?? name,
                alternateName: input.username ? `@${input.username}` : undefined,
                url: input.canonical,
                description: input.bio || undefined,
              },
            }),
          },
        ]
      : [];
  return { meta, links, scripts };
}
