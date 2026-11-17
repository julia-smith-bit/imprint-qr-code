import { useEffect, useState } from "react";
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
import type { EventEntry } from "@/lib/analytics";
import type { HomeMissingReason, PublicCreation } from "@/lib/creations.functions";
import type { LinksData, PageLayout } from "@/lib/creations";
import { isPageLayout } from "@/lib/page-view";
import { pageBlocks, pageSocials } from "@/lib/link-hub";

type LinksPage = Extract<PublicCreation, { kind: "links" }>;

/** Same output on the server and in the browser, so hydration agrees. */
const BANNER_DATE = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/**
 * A Link Hub as visitors see it, wherever it's opened from: its own address
 * (/l/<id>), its owner's username (/@name) or a permanent code (/h/<code>).
 * `entry` says which, for analytics.
 */
export function LinkHubPage({
  id,
  page,
  entry = "page",
  newOwner = null,
}: {
  id: string;
  page: LinksPage;
  entry?: EventEntry;
  /** "@name has a new owner since …", for 30 days after a name changed hands. */
  newOwner?: { username: string; since: string } | null;
}) {
  const { trackClick, trackShare } = usePageTracking(id, entry);
  const theme = useResolvedTheme(page.theme);
  const heading = page.title || "Links";
  return (
    <PublicPageShell theme={theme} share={{ title: heading, onShare: trackShare }}>
      <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">
        {newOwner ? (
          <p
            className="self-center rounded-full bg-card px-3 py-1.5 text-center text-xs text-muted-foreground shadow-border"
            role="note"
          >
            @{newOwner.username} has a new owner since{" "}
            {BANNER_DATE.format(new Date(newOwner.since))}
          </p>
        ) : null}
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

/** What /@name or /h/<code> says when there's no page to show (always a 404). */
export function HomeMissingPage({
  reason,
  username,
}: {
  reason: HomeMissingReason;
  username: string | null;
}) {
  const copy: Record<HomeMissingReason, { title: string; body: string }> = {
    unknown: {
      title: "This page is not here",
      body: "There's no Identicuz page at this address. Check it for typos.",
    },
    "no-home": {
      title: "Nothing here yet",
      body: username
        ? `@${username} hasn't set up a Home page yet.`
        : "This account hasn't set up a Home page yet.",
    },
    unavailable: {
      title: "This page is no longer available",
      body: "Its owner's pages are offline.",
    },
    gone: {
      title: "This page no longer exists",
      body: "The account this code belonged to was deleted.",
    },
  };
  const { title, body } = copy[reason];
  return (
    <PublicPageShell>
      <MissingPage title={title} body={body} />
    </PublicPageShell>
  );
}
