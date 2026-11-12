import { createFileRoute } from "@tanstack/react-router";
import { contactToVCard, isCreationId, parseContactData } from "@/lib/creations";
import { sniffImageMime } from "@/lib/images";
import { asciiFilename, encodeVCard } from "@/lib/qr";

/** "Save contact" on a contact page: the card as a .vcf download. */
async function serveVCard(id: string): Promise<Response> {
  const notFound = new Response("Not found", { status: 404 });
  if (!isCreationId(id)) return notFound;
  const { getSql } = await import("@/lib/db");
  const { publicContactData, servableImage } = await import("@/lib/public-creation");
  const sql = await getSql();
  // Only while the account is live (the library_access view).
  const data = await publicContactData(sql, id);
  if (data === null) return notFound;
  const contact = parseContactData(data);
  if (!contact) return notFound;
  // The photo travels inside the card; contacts apps read JPEG and PNG.
  let photo: { mime: "image/jpeg" | "image/png"; base64: string } | undefined;
  if (contact.photoImageId) {
    const servable = await servableImage(sql, contact.photoImageId, id);
    const { images } = await import("@/lib/image-store.server");
    const bytes = servable ? await (await images()).get(contact.photoImageId) : null;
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
