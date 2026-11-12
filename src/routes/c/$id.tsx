import { createFileRoute, notFound } from "@tanstack/react-router";
import { ContactPageBody, MissingPage, PublicPageShell } from "@/components/public-page";
import { pageBanner, useResolvedTheme } from "@/components/page-theme-context";
import { usePageTracking } from "@/components/use-page-tracking";
import { contactView } from "@/lib/contact-page";
import { getPublicCreation } from "@/lib/creations.functions";
import { NOINDEX, NOT_FOUND_TITLE } from "@/lib/page-meta";
import { resolveTheme } from "@/lib/theme";

export const Route = createFileRoute("/c/$id")({
  // A missing page throws notFound(), so the server answers a real 404.
  loader: async ({ params }) => {
    const page = await getPublicCreation({ data: { id: params.id, kind: "contact" } });
    if (!page) throw notFound();
    return page;
  },
  // Never indexed, found or not: contact pages hold phone numbers and emails
  // (plans/master-plan.md ground rule 12). src/server.ts adds the header too.
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [NOT_FOUND_TITLE, NOINDEX] };
    const contact = loaderData.kind === "contact" ? loaderData.data : null;
    const name = contact?.name ?? "";
    const role = [contact?.jobTitle, contact?.org].filter(Boolean).join(", ");
    const title = name ? `${name} · Identicuz` : "Contact · Identicuz";
    const description = role ? `${name}, ${role}` : name || "A contact card from Identicuz.";
    return {
      meta: [
        { title },
        NOINDEX,
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { name: "theme-color", content: resolveTheme(loaderData.theme).colors.background },
      ],
    };
  },
  component: ContactPage,
  notFoundComponent: () => (
    <PublicPageShell>
      <MissingPage what="contact card" />
    </PublicPageShell>
  ),
});

function ContactPage() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  const { trackAction, trackClick, trackShare } = usePageTracking(id);
  const theme = useResolvedTheme(page.theme);

  // getPublicCreation already checked the kind; this narrows the type.
  if (page.kind !== "contact") {
    return (
      <PublicPageShell>
        <MissingPage what="contact card" />
      </PublicPageShell>
    );
  }

  return (
    <PublicPageShell theme={theme} share={{ title: page.data.name, onShare: trackShare }}>
      <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">
        <ContactPageBody
          view={contactView(page.data, page.logoImageId, page.layout)}
          banner={pageBanner(theme)}
          saveHref={`/api/vcard/${id}`}
          verified={page.verifiedOrg}
          onAction={trackAction}
          onOpen={trackClick}
        />
      </div>
    </PublicPageShell>
  );
}
