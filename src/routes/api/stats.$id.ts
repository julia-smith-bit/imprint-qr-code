import { createFileRoute } from "@tanstack/react-router";
import { isRangeDays } from "@/lib/analytics";
import { isCreationId } from "@/lib/creations";
import { asciiFilename } from "@/lib/qr";

const COLUMNS = [
  "time_utc",
  "type",
  "source",
  "target_label",
  "target_url",
  "referrer",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "country",
  "region",
  "city",
  "device",
  "os",
  "browser",
] as const;

type ExportRow = Record<(typeof COLUMNS)[number], string | Date | null>;

/** RFC 4180 quoting, plus a leading ' on anything a spreadsheet would run. */
function csvCell(value: string | Date | null): string {
  if (value === null) return "";
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * Raw events for one page as CSV, for its owner only. The visitor hash is
 * left out: it means nothing outside its day and isn't the owner's data.
 */
async function exportCsv(request: Request, id: string): Promise<Response> {
  const denied = new Response("Not found", {
    status: 404,
    headers: { "Cache-Control": "no-store" },
  });
  if (!isCreationId(id)) return denied;
  const { getSession } = await import("@/lib/session.server");
  const session = await getSession();
  if (!session) return denied;
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const pages = await sql<{ library_id: string; title: string }>`
    select library_id, title from creations where id = ${id}
  `;
  const page = pages[0];
  if (!page || page.library_id !== session.libraryId) return denied;

  const requested = Number(new URL(request.url).searchParams.get("days"));
  const days = isRangeDays(requested) ? requested : 30;
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = await sql<ExportRow>`
    select created_at as time_utc, type, source, target_label, target_url,
      referrer_host as referrer, utm_source, utm_medium, utm_campaign,
      country, region, city, device, os, browser
    from page_events
    where creation_id = ${id} and created_at >= ${since}::timestamptz
    order by created_at
  `;
  const lines = [
    COLUMNS.join(","),
    ...rows.map((row) => COLUMNS.map((column) => csvCell(row[column])).join(",")),
  ];
  const stem = asciiFilename(page.title.trim() || "page", "png").replace(/\.png$/, "");
  // The byte-order mark (U+FEFF) tells Excel the file is UTF-8 (accents, emojis).
  const bom = String.fromCharCode(0xfeff);
  return new Response(`${bom}${lines.join("\r\n")}\r\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="identicuz-${stem}-${days}d.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const Route = createFileRoute("/api/stats/$id")({
  server: {
    handlers: {
      GET: async ({ request, params }) => exportCsv(request, params.id),
    },
  },
});
