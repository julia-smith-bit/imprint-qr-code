import { MissingPage, PublicPageShell } from "@/components/public-page";

/** Any address nothing answers. The server sends it with a 404 status. */
export function NotFoundPage() {
  return (
    <PublicPageShell>
      <MissingPage what="page" />
    </PublicPageShell>
  );
}
