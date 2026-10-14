import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  LinkListView,
  LogoCard,
  MissingPage,
  MonogramCard,
  PageHeading,
  PublicPageShell,
  imageSrc,
} from "@/components/public-page";
import { usePageTracking } from "@/components/use-page-tracking";
import { getPublicCreation } from "@/lib/creations.functions";
import type { LinkItem, PageLayout } from "@/lib/creations";

export const Route = createFileRoute("/l/$id")({
  loader: ({ params }) => getPublicCreation({ data: { id: params.id, kind: "links" } }),
  head: ({ loaderData }) => {
    const title = loaderData?.title ? `${loaderData.title} · Imprint` : "Links · Imprint";
    const bio = loaderData?.kind === "links" ? loaderData.data.bio : "";
    const description =
      bio.replace(/\s+/g, " ").slice(0, 160) ||
      "A page of links, opened from an Imprint QR code.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
      ],
    };
  },
  component: LinksPage,
});

function LinksPage() {
  const page = Route.useLoaderData();
  const { id } = Route.useParams();
  const { trackClick } = usePageTracking(id);

  if (!page || page.kind !== "links") {
    return (
      <PublicPageShell>
        <MissingPage what="link list" />
      </PublicPageShell>
    );
  }

  const heading = page.title || "Links";
  return (
    <PublicPageShell>
      <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">
        <PageHeading
          title={heading}
          subtitle={page.data.bio || undefined}
          media={
            page.logoImageId ? (
              <LogoCard imageId={page.logoImageId} />
            ) : (
              <MonogramCard text={heading} />
            )
          }
        />
        <LinkList
          pageId={id}
          links={page.data.links}
          defaultLayout={page.layout}
          onOpen={trackClick}
        />
      </div>
    </PublicPageShell>
  );
}

const VIEW_KEY = "imprint-view:";

function LinkList({
  pageId,
  links,
  defaultLayout,
  onOpen,
}: {
  pageId: string;
  links: LinkItem[];
  defaultLayout: PageLayout;
  /** A link was opened (left or middle click), by its position. */
  onOpen: (index: number) => void;
}) {
  const [layout, setLayout] = useState<PageLayout>(defaultLayout);

  // A visitor's own choice wins, read after hydration so SSR stays stable.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY + pageId);
      if (saved === "simple" || saved === "visual") setLayout(saved);
    } catch {
      // storage blocked: keep the creator's default
    }
  }, [pageId]);

  function choose(next: PageLayout) {
    setLayout(next);
    try {
      localStorage.setItem(VIEW_KEY + pageId, next);
    } catch {
      // storage blocked: the choice lasts for this visit
    }
  }

  return (
    <LinkListView
      links={links.map((link) => ({
        label: link.label,
        url: link.url,
        imageSrc: link.imageId ? imageSrc(link.imageId) : null,
      }))}
      layout={layout}
      onLayoutChange={choose}
      onOpen={onOpen}
    />
  );
}
