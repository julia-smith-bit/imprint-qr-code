import { isProduction, readEnv } from "@/lib/env.server";

/**
 * TXT records for a name, over Cloudflare's DNS-over-HTTPS JSON API (Workers
 * and Functions have no resolver of their own). An empty list when there are
 * none or the lookup fails.
 */
export async function resolveTxt(name: string): Promise<string[]> {
  const url = new URL("https://cloudflare-dns.com/dns-query");
  url.searchParams.set("name", name);
  url.searchParams.set("type", "TXT");
  try {
    const response = await fetch(url, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as { Answer?: { type: number; data: string }[] };
    return (body.Answer ?? []).filter((answer) => answer.type === 16).map((answer) => answer.data);
  } catch {
    return [];
  }
}

/** Local dev only: DEV_DNS_ACCEPT=1 treats every DNS check as passed. */
export function devDnsAccept(): boolean {
  return !isProduction() && readEnv("DEV_DNS_ACCEPT") === "1";
}
