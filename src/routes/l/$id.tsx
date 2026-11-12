import { useEffect, useState } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  LinkHubContent,
  LogoCard,
  MissingPage,
  MonogramCard,
  PageHeading,
  PublicPageShell,
  type OpenHandler,
} from "@/components/public-page";
import { pageBanner, useResolvedTheme } from "@/components/page-theme-context";
import { usePageTracking } from "@/components/use-page-tracking";
import { getPublicCreation } from "@/lib/creations.functions";
import { NOINDEX, NOT_FOUND_TITLE } from "@/lib/page-meta";
import type { LinksData, PageLayout } from "@/lib/creations";
import { isPageLayout } from "@/lib/page-view";
import { pageBlocks, pageSocials } from "@/lib/link-hub";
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
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { name: "theme-color", content: resolveTheme(loaderData.theme).colors.background },
      ],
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
  const { trackClick, trackShare } = usePageTracking(id);
  const theme = useResolvedTheme(page.theme);

  // getPublicCreation already checked the kind; this narrows the type.
  if (page.kind !== "links") {
    return (
      <PublicPageShell>
        <MissingPage what="link list" />
      </PublicPageShell>
    );
  }

  const heading = page.title || "Links";
  return (
    <PublicPageShell theme={theme} share={{ title: heading, onShare: trackShare }}>
      <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">
        <PageHeading
          title={heading}
          verified={page.verifiedOrg}
          subtitle={page.data.bio || undefined}
          banner={pageBanner(theme)}
          media={
            page.logoImageId ? (
              <LogoCard imageId={page.logoImageId} />
            ) : (
              <MonogramCard text={heading} />
            )
          }
        />
        <LinkHub pageId={id} data={page.data} defaultLayout={page.layout} onOpen={trackClick} />
      </div>
    </PublicPageShell>
  );
}

const VIEW_KEY = "imprint-view:";

function LinkHub({
  pageId,
  data,
  defaultLayout,
  onOpen,
}: {
  pageId: string;
  data: LinksData;
  defaultLayout: PageLayout;
  /** A link or profile was opened (left or middle click). */
  onOpen: OpenHandler;
}) {
  const [layout, setLayout] = useState<PageLayout>(defaultLayout);

  // A visitor's own choice wins, read after hydration so SSR stays stable.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY + pageId);
      if (isPageLayout(saved)) setLayout(saved);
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
    <LinkHubContent
      blocks={pageBlocks(data.items)}
      socials={pageSocials(data.socials)}
      socialsAt={data.socialsAt}
      layout={layout}
      onLayoutChange={choose}
      onOpen={onOpen}
    />
  );
}
