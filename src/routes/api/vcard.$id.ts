import { createFileRoute } from "@tanstack/react-router";
import { contactToVCard, isCreationId, parseContactData } from "@/lib/creations";
import { asciiFilename, encodeVCard } from "@/lib/qr";

/** "Save contact" on a contact page: the card as a .vcf download. */
async function serveVCard(id: string): Promise<Response> {
  const notFound = new Response("Not found", { status: 404 });
  if (!isCreationId(id)) return notFound;
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<{ kind: string; data: string }>`
    select kind, data from creations where id = ${id}
  `;
  const row = rows[0];
  if (!row || row.kind !== "contact") return notFound;
  const contact = parseContactData(row.data);
  if (!contact) return notFound;
  const stem = asciiFilename(contact.name, "png").replace(/\.png$/, "");
  return new Response(`${encodeVCard(contactToVCard(contact)).replace(/\n/g, "\r\n")}\r\n`, {
    status: 200,
    headers: {
      "Content-Type": "text/vcard; charset=utf-8",
      "Content-Disposition": `attachment; filename="${stem}.vcf"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export const Route = createFileRoute("/api/vcard/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => serveVCard(params.id),
    },
  },
});
