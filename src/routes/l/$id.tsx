import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight, LayoutGrid, Rows3 } from "lucide-react";
import {
  LogoCard,
  MissingPage,
  MonogramCard,
  PageHeading,
  PublicPageShell,
  cardLinkClass,
  imageSrc,
} from "@/components/public-page";
import { usePageTracking } from "@/components/use-page-tracking";
import { getPublicCreation } from "@/lib/creations.functions";
import { linkHost, type LinkItem, type PageLayout } from "@/lib/creations";
import { cn } from "@/lib/utils";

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
    <section className="flex flex-col gap-3" aria-label="Links">
      <div className="flex justify-end">
        <div
          className="inline-flex rounded-full bg-card p-1 shadow-border"
          role="group"
          aria-label="Link view"
        >
          {(
            [
              { value: "simple", label: "List view", Icon: Rows3 },
              { value: "visual", label: "Cover view", Icon: LayoutGrid },
            ] as const
          ).map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => choose(value)}
              aria-pressed={layout === value}
              aria-label={label}
              title={label}
              className={cn(
                "pressable flex size-9 items-center justify-center rounded-full duration-quick ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                layout === value
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
            </button>
          ))}
        </div>
      </div>

      {layout === "visual" ? (
        <ul className="grid grid-cols-2 gap-3">
          {links.map((link, index) => (
            <li key={`${link.url}-${index}`} className="min-w-0">
              <CoverCard link={link} onOpen={() => onOpen(index)} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-3">
          {links.map((link, index) => (
            <li key={`${link.url}-${index}`}>
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onOpen(index)}
                onAuxClick={(event) => {
                  if (event.button === 1) onOpen(index);
                }}
                className={cn(
                  cardLinkClass,
                  "flex min-h-16 items-center justify-between gap-4 px-5 py-3",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-base font-medium">{link.label}</span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {linkHost(link.url)}
                  </span>
                </span>
                <ArrowBadge />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CoverCard({ link, onOpen }: { link: LinkItem; onOpen: () => void }) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onOpen}
      onAuxClick={(event) => {
        if (event.button === 1) onOpen();
      }}
      className={cn(cardLinkClass, "flex h-full flex-col overflow-hidden")}
    >
      <span className="relative block aspect-[3/4] w-full overflow-hidden bg-well">
        {link.imageId ? (
          <img
            src={imageSrc(link.imageId)}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-slow ease-out group-hover:scale-[1.03]"
          />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center">
            <span className="font-display text-5xl leading-none text-foreground/80" aria-hidden>
              {link.label.charAt(0).toUpperCase()}
            </span>
            <span className="max-w-full truncate text-xs text-muted-foreground">
              {linkHost(link.url)}
            </span>
          </span>
        )}
      </span>
      <span className="flex items-start justify-between gap-2 p-3">
        <span className="min-w-0">
          <span className="line-clamp-2 text-sm font-medium leading-snug">{link.label}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {linkHost(link.url)}
          </span>
        </span>
        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      </span>
    </a>
  );
}

function ArrowBadge() {
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-well text-foreground transition-transform duration-quick ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
      <ArrowUpRight className="size-4" aria-hidden />
    </span>
  );
}
