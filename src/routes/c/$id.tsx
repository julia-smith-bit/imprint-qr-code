import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, Globe, Mail, Phone, UserRoundPlus } from "lucide-react";
import type { ReactNode } from "react";
import {
  LogoCard,
  MissingPage,
  MonogramCard,
  PageHeading,
  PublicPageShell,
  cardLinkClass,
} from "@/components/public-page";
import { Button } from "@/components/ui/button";
import { usePageTracking } from "@/components/use-page-tracking";
import { getPublicCreation } from "@/lib/creations.functions";
import { linkHost } from "@/lib/creations";
import { cn } from "@/lib/utils";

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

        <div className="flex flex-col gap-3">
          {contact.phone ? (
            <ContactRow
              href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}
              icon={<Phone className="size-4" aria-hidden />}
              label="Call"
              value={contact.phone}
              onOpen={() => trackAction("call")}
            />
          ) : null}
          {contact.email ? (
            <ContactRow
              href={`mailto:${contact.email}`}
              icon={<Mail className="size-4" aria-hidden />}
              label="Email"
              value={contact.email}
              onOpen={() => trackAction("email")}
            />
          ) : null}
          {contact.website ? (
            <ContactRow
              href={contact.website}
              external
              icon={<Globe className="size-4" aria-hidden />}
              label="Website"
              value={linkHost(contact.website)}
              onOpen={() => trackAction("website")}
            />
          ) : null}
        </div>

        <Button asChild size="lg" className="w-full">
          <a href={`/api/vcard/${id}`} download onClick={() => trackAction("save")}>
            <UserRoundPlus />
            Save contact
          </a>
        </Button>
      </div>
    </PublicPageShell>
  );
}

function ContactRow({
  href,
  icon,
  label,
  value,
  external = false,
  onOpen,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value: string;
  external?: boolean;
  onOpen: () => void;
}) {
  return (
    <a
      href={href}
      onClick={onOpen}
      onAuxClick={(event) => {
        if (event.button === 1) onOpen();
      }}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className={cn(cardLinkClass, "flex min-h-16 items-center gap-4 px-4 py-3")}
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium uppercase tracking-mark text-muted-foreground">
          {label}
        </span>
        <span className="block truncate text-base font-medium">{value}</span>
      </span>
      {external ? (
        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </a>
  );
}
