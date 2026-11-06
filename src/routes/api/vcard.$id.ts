import { createFileRoute } from "@tanstack/react-router";
import { contactToVCard, isCreationId, parseContactData } from "@/lib/creations";
import { sniffImageMime } from "@/lib/images";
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
  // The photo travels inside the card; contacts apps read JPEG and PNG.
  let photo: { mime: "image/jpeg" | "image/png"; base64: string } | undefined;
  if (contact.photoImageId) {
    const rows = await sql<{ id: string }>`
      select id from images where id = ${contact.photoImageId} and creation_id = ${id}
    `;
    const { images } = await import("@/lib/image-store.server");
    const bytes = rows[0] ? await (await images()).get(rows[0].id) : null;
    const mime = bytes ? sniffImageMime(bytes) : null;
    if (bytes && (mime === "image/jpeg" || mime === "image/png")) {
      photo = { mime, base64: Buffer.from(bytes).toString("base64") };
    }
  }
  const stem = asciiFilename(contact.name, "png").replace(/\.png$/, "");
  return new Response(`${encodeVCard(contactToVCard(contact, photo)).replace(/\n/g, "\r\n")}\r\n`, {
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
