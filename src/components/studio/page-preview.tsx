import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, Link2, Monitor, Smartphone, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeScope } from "@/components/page-theme";
import { useResolvedTheme } from "@/components/page-theme-context";
import {
  ContactPageBody,
  LinkHubContent,
  PagePhoto,
  PhotoSpacer,
  LogoCard,
  MonogramCard,
  PageHeading,
  PublicPageFooter,
} from "@/components/public-page";
import { ChoiceTiles, type ChoiceOption } from "@/components/studio/choice-tiles";
import { PageCorners, PageDock } from "@/components/page-corner-bar";
import {
  imagePreview,
  type ContactDraft,
  type FoundCover,
  type LinksDraft,
} from "@/components/studio/drafts";
import type { CreationKind } from "@/lib/creations";
import { imageSrc } from "@/lib/images";
import { contactPreview, linksPreview, type PreviewCover } from "@/lib/page-preview";
import { cn } from "@/lib/utils";

/**
 * The widths the preview renders at before scaling to fit: the public page's
 * column (`max-w-md`, as on a phone) and a laptop window, where a full-width
 * banner is much wider than it is tall and crops the most.
 */
const PREVIEW_WIDTHS = { phone: 448, desktop: 1280 } as const;
type PreviewSize = keyof typeof PREVIEW_WIDTHS;
const SIZE_OPTIONS: readonly ChoiceOption<PreviewSize>[] = [
  { value: "phone", label: "Phone", icon: <Smartphone /> },
  { value: "desktop", label: "Desktop", icon: <Monitor /> },
];
/** Stands in for a page photo that may not be stored yet (only its settings matter here). */
const PREVIEW_IMAGE_ID = "previewphoto00000000";

function ignore() {}

/** A found cover as the preview shows it (only while its row keeps that address). */
function previewCover(cover: FoundCover | undefined): PreviewCover | null {
  const src = cover?.upload ?? (cover?.imageId ? imageSrc(cover.imageId) : null);
  return cover && src && cover.previewFor
    ? { src, for: cover.previewFor, crop: cover.crop, ratio: cover.ratio }
    : null;
}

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
  const [size, setSize] = useState<PreviewSize>("phone");
  const width = PREVIEW_WIDTHS[size];
  const style = pageKind === "links" ? linksDraft : contactDraft;
  const bannerSrc = imagePreview(style.banner.image);
  // The draft's photo settings, with a stand-in id (the image may not be stored yet).
  const theme = useResolvedTheme(
    bannerSrc
      ? {
          ...style.theme,
          banner: {
            imageId: PREVIEW_IMAGE_ID,
            focus: style.banner.focus,
            ...(style.banner.ratio ? { ratio: style.banner.ratio } : {}),
            ...(style.banner.ratio && style.banner.crop ? { crop: style.banner.crop } : {}),
            display: style.banner.display,
            height: style.banner.height,
            fade: style.banner.fade,
            tint: style.banner.tint,
            blur: style.banner.blur,
          },
        }
      : style.theme,
  );
  const photo = bannerSrc ? theme.photo : null;
  const banner =
    bannerSrc && photo?.display === "framed"
      ? { src: bannerSrc, focus: photo.focus, crop: photo.crop, ratio: photo.ratio }
      : null;
  const backdrop = bannerSrc && photo && photo.display !== "framed" ? photo : null;
  let empty: boolean;
  let body: ReactNode;
  let shareTitle: string;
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
              crop: row.crop,
              ratio: row.ratio,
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
    shareTitle = heading;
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
      phoneCountry: contactDraft.phoneCountry,
      emails: contactDraft.emails,
      links: contactDraft.links.map((row) => ({
        id: row.key,
        label: row.label,
        url: row.url,
        cover: previewCover(row.cover),
      })),
      socials: contactDraft.socials.map((row) => ({
        id: row.key,
        platform: row.platform,
        value: row.value,
      })),
      logoSrc: imagePreview(contactDraft.logo),
      photoSrc: imagePreview(contactDraft.photo),
      photoArea: contactDraft.photoArea,
      layout: contactDraft.layout,
      websiteCover: previewCover(contactDraft.websiteCover),
    });
    empty = contact.empty;
    shareTitle = contact.name;
    body = <ContactPageBody view={contact} banner={banner} />;
  }

  return (
    <div className="rounded-2xl bg-card p-4 text-card-foreground shadow-border">
      <div className="flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-well">
        {empty ? (
          <EmptyPagePreview kind={pageKind} />
        ) : (
          <ThemeScope
            theme={theme}
            className="size-full"
            // Banner heights follow the width the page is drawn at (1% of it).
            style={{ "--page-vw": `${width / 100}px` }}
          >
            <ScaledPage
              width={width}
              isolate={Boolean(backdrop)}
              backdrop={
                backdrop && bannerSrc
                  ? (visible) => (
                      <PagePhoto photo={backdrop} src={bannerSrc} preview visibleHeight={visible} />
                    )
                  : undefined
              }
            >
              {/* The public page's shell and body (routes/l, routes/c), minus the full-height viewport. */}
              {/* Its Identicuz mark and Share: the top corners on a phone, the dock on a desktop. */}
              {size === "phone" ? <PageCorners title={shareTitle} preview /> : null}
              <div
                className={cn(
                  "mx-auto flex w-full max-w-md flex-col px-4",
                  size === "phone" && backdrop?.display !== "banner" ? "pt-[4.5rem]" : "pt-8",
                  size === "phone" ? "pb-12" : "pb-36",
                )}
              >
                {backdrop ? <PhotoSpacer photo={backdrop} /> : null}
                <div className="stagger-in flex flex-col gap-8 pt-4 sm:pt-8">{body}</div>
                <PublicPageFooter />
              </div>
              {size === "desktop" ? <PageDock title={shareTitle} preview /> : null}
            </ScaledPage>
          </ThemeScope>
        )}
      </div>
      {empty ? null : (
        <ChoiceTiles
          legend="Preview size"
          hideLegend
          size="sm"
          value={size}
          options={SIZE_OPTIONS}
          onChange={setSize}
          className="mt-3"
        />
      )}
    </div>
  );
}

/**
 * Renders a page at its real width, zoomed to the well's width so it reads as
 * a phone screen. Scrolls; the page inside is inert (no clicks, focus, or
 * tracking), the preview is only a picture of it. Inline-size containment
 * keeps the page's fixed width from widening the card on narrow screens.
 */
function ScaledPage({
  children,
  width,
  isolate = false,
  backdrop,
}: {
  children: ReactNode;
  /** The width the page is laid out at before scaling. */
  width: number;
  /** The page has a photo layer behind its content. */
  isolate?: boolean;
  /** The page photo, given the visible height of the preview in page pixels. */
  backdrop?: (visibleHeight: number) => ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      if (viewport.clientWidth > 0) setScale(viewport.clientWidth / width);
      setViewportHeight(viewport.clientHeight);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [width]);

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
        className={isolate ? "page-theme relative isolate" : "page-theme"}
        style={{
          width,
          zoom: scale ?? 1,
          // Floored: a rounding pixel over would add a scrollbar to short pages.
          minHeight: scale ? Math.floor(viewportHeight / scale) - 1 : undefined,
          visibility: scale === null ? "hidden" : undefined,
        }}
      >
        {backdrop && scale ? backdrop(Math.floor(viewportHeight / scale)) : null}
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
