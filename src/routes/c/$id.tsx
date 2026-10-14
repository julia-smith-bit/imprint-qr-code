import { createFileRoute } from "@tanstack/react-router";
import {
  ContactDetails,
  LogoCard,
  MissingPage,
  MonogramCard,
  PageHeading,
  PublicPageShell,
} from "@/components/public-page";
import { usePageTracking } from "@/components/use-page-tracking";
import { getPublicCreation } from "@/lib/creations.functions";

export const Route = createFileRoute("/c/$id")({
  loader: ({ params }) => getPublicCreation({ data: { id: params.id, kind: "contact" } }),
  head: ({ loaderData }) => {
    const name = loaderData?.kind === "contact" ? loaderData.data.name : "";
    const org = loaderData?.kind === "contact" ? loaderData.data.org : "";
    const title = name ? `${name} · Imprint` : "Contact · Imprint";
    const description = org ? `${name}, ${org}` : name || "A contact card from Imprint.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
      ],
    };
  },
  component: ContactPage,
});

function ContactPage() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  const { trackAction } = usePageTracking(id);

  if (!page || page.kind !== "contact") {
    return (
      <PublicPageShell>
        <MissingPage what="contact card" />
      </PublicPageShell>
    );
  }

  const contact = page.data;
  return (
    <PublicPageShell>
      <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">
        <PageHeading
          title={contact.name}
          subtitle={contact.org || undefined}
          media={
            page.logoImageId ? (
              <LogoCard imageId={page.logoImageId} />
            ) : (
              <MonogramCard text={contact.name} />
            )
          }
        />

        <ContactDetails
          contact={contact}
          saveHref={`/api/vcard/${id}`}
          onAction={trackAction}
        />
      </div>
    </PublicPageShell>
  );
}
