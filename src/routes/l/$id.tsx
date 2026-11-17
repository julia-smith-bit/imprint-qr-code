import { createFileRoute, notFound } from "@tanstack/react-router";
import { LinkHubPage } from "@/components/link-hub-page";
import { MissingPage, PublicPageShell } from "@/components/public-page";
import { getPublicCreation } from "@/lib/creations.functions";
import { NOINDEX, NOT_FOUND_TITLE } from "@/lib/page-meta";
import { resolveTheme } from "@/lib/theme";

export const Route = createFileRoute("/l/$id")({
  // A missing page throws notFound(), so the server answers a real 404.
  loader: async ({ params }) => {
    const page = await getPublicCreation({ data: { id: params.id, kind: "links" } });
    if (!page) throw notFound();
    return page;
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [NOT_FOUND_TITLE, NOINDEX] };
    const title = loaderData.title ? `${loaderData.title} · Identicuz` : "Links · Identicuz";
    const bio = loaderData?.kind === "links" ? loaderData.data.bio : "";
    const description =
      bio.replace(/\s+/g, " ").slice(0, 160) ||
      "A page of links, opened from an Identicuz QR code.";
    // Search engines index a Home page once, at /@name; any other Link Hub's
    // address isn't indexed on its own (plans/master-plan.md D11).
    const canonical = loaderData.homeCanonical ?? null;
    return {
      meta: [
        { title },
        ...(canonical ? [] : [NOINDEX]),
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "theme-color", content: resolveTheme(loaderData.theme).colors.background },
      ],
      links: canonical ? [{ rel: "canonical", href: canonical }] : [],
    };
  },
  component: LinksPage,
  notFoundComponent: () => (
    <PublicPageShell>
      <MissingPage what="link list" />
    </PublicPageShell>
  ),
});

function LinksPage() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  // getPublicCreation already checked the kind; this narrows the type.
  if (page.kind !== "links") {
    return (
      <PublicPageShell>
        <MissingPage what="link list" />
      </PublicPageShell>
    );
  }
  return <LinkHubPage id={id} page={page} entry="page" />;
}
