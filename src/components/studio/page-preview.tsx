import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, Link2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeScope } from "@/components/page-theme";
import { useResolvedTheme } from "@/components/page-theme-context";
import {
  ContactPageBody,
  LinkHubContent,
  LogoCard,
  MonogramCard,
  PageHeading,
  PublicPageFooter,
} from "@/components/public-page";
import { imagePreview, type ContactDraft, type LinksDraft } from "@/components/studio/drafts";
import type { CreationKind } from "@/lib/creations";
import { contactPreview, linksPreview } from "@/lib/page-preview";

/** The public page column (`max-w-md`); the preview renders at this width and scales to fit. */
const PAGE_WIDTH = 448;

function ignore() {}

/**
 * The Link tab: the page as visitors will see it, drawn from the draft so it
 * follows every keystroke like the mark does, then the address to share.
 */
export function LinkPanel({
  pageKind,
  linksDraft,
  contactDraft,
  pageUrl,
}: {
  pageKind: CreationKind;
  linksDraft: LinksDraft;
  contactDraft: ContactDraft;
  /** The saved page's plain address (no scan marker), or null before the first save. */
  pageUrl: string | null;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!pageUrl) return;
    try {
      await navigator.clipboard.writeText(pageUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <>
      <PagePreviewCard pageKind={pageKind} linksDraft={linksDraft} contactDraft={contactDraft} />

      <div className="flex flex-col gap-2 px-1">
        <p className="truncate text-xs text-muted-foreground" title={pageUrl ?? undefined}>
          {pageUrl ? pageUrl.replace(/^https?:\/\//, "") : "The link appears once the page saves."}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={!pageUrl}
            onClick={() => void copy()}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy link"}
          </Button>
          {pageUrl ? (
            <Button asChild size="lg" variant="outline" className="w-full">
              <a href={pageUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Open page
              </a>
            </Button>
          ) : (
            <Button type="button" size="lg" variant="outline" className="w-full" disabled>
              <ExternalLink />
              Open page
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** The live page on the same card and well as the QR mark. */
export function PagePreviewCard({
  pageKind,
  linksDraft,
  contactDraft,
}: {
  pageKind: CreationKind;
  linksDraft: LinksDraft;
  contactDraft: ContactDraft;
}) {
  const style = pageKind === "links" ? linksDraft : contactDraft;
  const theme = useResolvedTheme(style.theme);
  const bannerSrc = imagePreview(style.banner.image);
  const banner = bannerSrc ? { src: bannerSrc, focus: style.banner.focus } : null;
  let empty: boolean;
  let body: ReactNode;
  if (pageKind === "links") {
    const page = linksPreview({
      title: linksDraft.title,
      bio: linksDraft.bio,
      layout: linksDraft.layout,
      logoSrc: imagePreview(linksDraft.logo),
      items: linksDraft.items.map((row) =>
        row.type === "link"
          ? {
              type: "link" as const,
              id: row.key,
              label: row.label,
              url: row.url,
              imageSrc: imagePreview(row.image),
              featured: row.featured,
            }
          : { type: row.type, id: row.key, text: row.text },
      ),
      socials: linksDraft.socials.map((row) => ({
        id: row.key,
        platform: row.platform,
        value: row.value,
      })),
      socialsAt: linksDraft.socialsAt,
    });
    const heading = page.title || "Links";
    empty = page.empty;
    body = (
      <>
        <PageHeading
          title={heading}
          subtitle={page.bio || undefined}
          banner={banner}
          media={page.logoSrc ? <LogoCard src={page.logoSrc} /> : <MonogramCard text={heading} />}
        />
        <LinkHubContent
          blocks={page.blocks}
          socials={page.socials}
          socialsAt={page.socialsAt}
          layout={page.layout}
          onLayoutChange={ignore}
        />
      </>
    );
  } else {
    const contact = contactPreview({
      name: contactDraft.name,
      org: contactDraft.org,
      website: contactDraft.website,
      pronouns: contactDraft.pronouns,
      jobTitle: contactDraft.jobTitle,
      note: contactDraft.note,
      address: contactDraft.address,
      phones: contactDraft.phones,
      emails: contactDraft.emails,
      links: contactDraft.links.map((row) => ({ id: row.key, label: row.label, url: row.url })),
      socials: contactDraft.socials.map((row) => ({
        id: row.key,
        platform: row.platform,
        value: row.value,
      })),
      logoSrc: imagePreview(contactDraft.logo),
      photoSrc: imagePreview(contactDraft.photo),
    });
    empty = contact.empty;
    body = <ContactPageBody view={contact} banner={banner} />;
  }

  return (
    <div className="rounded-2xl bg-card p-4 text-card-foreground shadow-border">
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-well">
        {empty ? (
          <EmptyPagePreview kind={pageKind} />
        ) : (
          <ThemeScope theme={theme} className="size-full">
            <ScaledPage>
              {/* The public page's shell and body (routes/l, routes/c), minus the full-height viewport. */}
              <div className="flex flex-col px-4 pb-12 pt-8">
                <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">{body}</div>
                <PublicPageFooter />
              </div>
            </ScaledPage>
          </ThemeScope>
        )}
      </div>
    </div>
  );
}

/**
 * Renders a page at its real width, zoomed to the well's width so it reads as
 * a phone screen. Scrolls; the page inside is inert (no clicks, focus, or
 * tracking), the preview is only a picture of it. Inline-size containment
 * keeps the page's fixed width from widening the card on narrow screens.
 */
function ScaledPage({ children }: { children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      if (viewport.clientWidth > 0) setScale(viewport.clientWidth / PAGE_WIDTH);
      setViewportHeight(viewport.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={viewportRef}
      role="region"
      aria-label="Live page preview"
      tabIndex={0}
      className="size-full overflow-y-auto overflow-x-hidden overscroll-contain [contain:inline-size] [scrollbar-gutter:stable] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {/* Painted here too, so a background pattern scales with the page. */}
      <div
        inert
        className="page-theme"
        style={{
          width: PAGE_WIDTH,
          zoom: scale ?? 1,
          // Floored: a rounding pixel over would add a scrollbar to short pages.
          minHeight: scale ? Math.floor(viewportHeight / scale) - 1 : undefined,
          visibility: scale === null ? "hidden" : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function EmptyPagePreview({ kind }: { kind: CreationKind }) {
  const Icon = kind === "links" ? Link2 : UserRound;
  return (
    <div className="flex flex-col items-center gap-3 px-6 text-center text-muted-foreground">
      <Icon className="size-8" strokeWidth={1.5} aria-hidden />
      <p className="text-sm">Your page will appear here</p>
    </div>
  );
}
