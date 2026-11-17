import type { MouseEvent, ReactNode } from "react";
import {
  ArrowUpRight,
  BadgeCheck,
  Globe,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Mail,
  MapPin,
  Phone,
  Rows3,
  UserRoundPlus,
} from "lucide-react";
import { FlagBadge } from "@/components/country-flag";
import { countryName } from "@/lib/country-names";
import { CroppedImage, exactAreaStyle } from "@/components/cropped-image";
import { PageBar } from "@/components/page-corner-bar";
import { ThemeScope } from "@/components/page-theme";
import { DEFAULT_RESOLVED, usePageTheme } from "@/components/page-theme-context";
import { SocialIcon } from "@/components/social-icon";
import { Button } from "@/components/ui/button";
import type { ContactAction, ShareChannel } from "@/lib/analytics";
import { packBento, type BentoKind, type BentoShape } from "@/lib/bento";
import { cropAspect, type ImageCrop } from "@/lib/crop";
import { contactRowLabel, type ContactView } from "@/lib/contact-page";
import type { PageLayout } from "@/lib/creations";
import { linkHost, mapsUrl } from "@/lib/page-view";
import { imageSrc } from "@/lib/images";
import type { PageBlock, PageLink, PageSocial } from "@/lib/link-hub";
import type { BannerFocus, ResolvedPhoto, ResolvedTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Layout shared by every public page a QR code opens (/l/… and /c/…), in its theme. */
export function PublicPageShell({
  theme = DEFAULT_RESOLVED,
  share,
  children,
}: {
  theme?: ResolvedTheme;
  /** A creator's page: the Identicuz mark and Share in the top corners. */
  share?: { title: string; onShare?: (channel: ShareChannel) => void };
  children: ReactNode;
}) {
  // Framed photos stay in the heading; a banner or whole-page photo is drawn here.
  const photo = theme.photo && theme.photo.display !== "framed" ? theme.photo : null;
  return (
    <ThemeScope theme={theme} document className={cn("min-h-dvh", photo && "relative isolate")}>
      {photo ? <PagePhoto photo={photo} src={imageSrc(photo.imageId)} /> : null}
      {share ? <PageBar title={share.title} onShare={share.onShare} /> : null}
      <main
        className={cn(
          "page-shell mx-auto flex w-full max-w-md flex-col",
          share && cornerBarRoom(photo),
        )}
      >
        {photo ? <PhotoSpacer photo={photo} /> : null}
        {children}
        <PublicPageFooter />
      </main>
    </ThemeScope>
  );
}

/**
 * The page photo behind the content: full width at the top, fading into the
 * page (banner), or behind the whole page under a tint of its color. Purely
 * decorative. `preview`: inside the studio's scrolling preview, where the
 * whole-page photo sticks instead of being fixed to the window.
 */
export function PagePhoto({
  photo,
  src,
  preview = false,
  visibleHeight = 0,
}: {
  photo: ResolvedPhoto;
  src: string;
  preview?: boolean;
  /** Preview only: the height of the visible area, which the photo fills. */
  visibleHeight?: number;
}) {
  if (photo.display === "page") {
    const position = { objectPosition: `center ${photo.focus}%` };
    return (
      <div
        aria-hidden
        className="page-photo-layer"
        data-blur={photo.blur ? "" : undefined}
        data-preview={preview ? "" : undefined}
        style={preview ? { height: visibleHeight, marginBottom: -visibleHeight } : undefined}
      >
        <img src={src} alt="" style={position} />
      </div>
    );
  }
  return (
    <div aria-hidden className="page-photo-banner">
      <CroppedImage
        src={src}
        crop={photo.crop}
        ratio={photo.ratio}
        position={`center ${photo.focus}%`}
        cover
        fetchPriority="high"
      />
    </div>
  );
}

/**
 * Room for the banner above the content. A framed logo or photo sits on the
 * banner's faded lower edge; with no frame the content starts below it, so
 * text never sits on the photo.
 */
export function PhotoSpacer({ photo }: { photo: ResolvedPhoto }) {
  const { media } = usePageTheme();
  if (photo.display !== "banner") return null;
  return (
    <div
      aria-hidden
      className="shrink-0"
      style={{
        height:
          media === "plain"
            ? "calc(var(--page-photo-height) - 1.5rem)"
            : "calc(var(--page-photo-height) - 5.5rem)",
      }}
    />
  );
}

/**
 * Room for the page's bar: on phones above the content for the corner
 * buttons (a banner already starts the content lower, so it needs none), on
 * wider screens below it for the dock.
 */
export function cornerBarRoom(photo: ResolvedPhoto | null): string {
  return cn("page-shell-dock", photo?.display !== "banner" && "page-shell-corner-bar");
}

/** The Identicuz mark sits in the page's bar now (PageBar). */
export function PublicPageFooter() {
  return (
    <footer className="mt-auto flex flex-col items-center gap-3 pt-12">
      <p className="text-center text-xs text-muted-foreground">
        Visits are counted anonymously, without cookies.
      </p>
    </footer>
  );
}

export { imageSrc };

/**
 * The creator's logo, framed the way the page's theme asks: on a card that
 * takes the logo's own shape (wide wordmarks stay wide, nothing is cropped),
 * in a circle, or with no frame. `src` shows an image that isn't stored yet
 * (the studio's live preview).
 */
export function LogoCard(props: { imageId: string } | { src: string }) {
  const { media } = usePageTheme();
  const src = "src" in props ? props.src : imageSrc(props.imageId);
  if (media === "circle") {
    return (
      <span className="flex size-24 items-center justify-center overflow-hidden rounded-full bg-card p-4 shadow-border sm:size-28">
        <LogoImage src={src} fit="square" className="block max-h-full max-w-full object-contain" />
      </span>
    );
  }
  if (media === "plain") {
    return (
      <LogoImage
        src={src}
        className="block h-auto max-h-24 w-auto max-w-[min(16rem,100%)] object-contain sm:max-h-28"
      />
    );
  }
  return (
    <span className="inline-flex max-w-full items-center justify-center rounded-2xl bg-card p-4 shadow-border">
      <LogoImage
        src={src}
        className="block h-auto max-h-24 w-auto max-w-[min(16rem,100%)] object-contain sm:max-h-28"
      />
    </span>
  );
}

/**
 * The logo, or the part of it the creator chose (the theme's logoCrop): the
 * frame then takes the area's shape, at the size the logo had (6rem tall,
 * 7rem on wider screens, never wider than 16rem). `square`: fitted inside a
 * square box (the circle frame). `className`: the image without an area.
 */
function LogoImage({
  src,
  className,
  fit = "height",
}: {
  src: string;
  className: string;
  fit?: "height" | "square";
}) {
  const { logoCrop } = usePageTheme();
  if (!logoCrop) return <img src={src} alt="" className={className} />;
  const aspect = cropAspect(logoCrop.crop, logoCrop.ratio);
  return (
    <span
      className={cn(
        "relative block shrink-0 overflow-hidden",
        fit === "height" && "[--logo-h:6rem] sm:[--logo-h:7rem]",
      )}
      style={
        fit === "square"
          ? { aspectRatio: String(aspect), width: aspect >= 1 ? "100%" : `${aspect * 100}%` }
          : {
              aspectRatio: String(aspect),
              width: `calc(var(--logo-h) * ${aspect})`,
              maxWidth: "min(16rem, 100%)",
            }
      }
    >
      <img src={src} alt="" style={exactAreaStyle(logoCrop.crop)} />
    </span>
  );
}

/** Stand-in for a missing logo: initials in the same frame (none when unframed). */
export function MonogramCard({ text }: { text: string }) {
  const { media } = usePageTheme();
  if (media === "plain") return null;
  const initials =
    text
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "·";
  return (
    <span
      className={cn(
        "flex size-20 items-center justify-center bg-card font-display text-4xl leading-none text-foreground shadow-border",
        media === "circle" ? "rounded-full" : "rounded-2xl",
      )}
      aria-hidden
    >
      {initials}
    </span>
  );
}

/** A photo above the title (framed). Text never sits on it. */
export type PageBannerImage = {
  src: string;
  focus: BannerFocus;
  /** The visible area and the photo's ratio, when one was chosen. */
  crop?: ImageCrop | null;
  ratio?: number | null;
};

export function PageHeading({
  title,
  subtitle,
  media,
  banner = null,
  round = false,
  verified = null,
}: {
  title: string;
  /** The company the owner is verified as: a badge under the title. */
  verified?: string | null;
  subtitle?: ReactNode;
  media: ReactNode;
  banner?: PageBannerImage | null;
  /** The media is round whatever the theme's logo frame (a contact photo). */
  round?: boolean;
}) {
  const theme = usePageTheme();
  const left = theme.align === "left";
  // A round logo or photo sits on the banner's lower edge, like a profile photo.
  const overlap = Boolean(banner && media && (round || theme.media === "circle"));
  return (
    <header
      className={cn(
        "flex flex-col gap-5",
        left ? "items-start text-left" : "items-center text-center",
      )}
    >
      {banner?.crop && banner.ratio ? (
        <span className="relative block aspect-[3/1] w-full self-stretch overflow-hidden rounded-2xl bg-well">
          <CroppedImage src={banner.src} crop={banner.crop} ratio={banner.ratio} />
        </span>
      ) : banner ? (
        <img
          src={banner.src}
          alt=""
          className="block aspect-[3/1] w-full self-stretch rounded-2xl bg-well object-cover"
          style={{ objectPosition: `center ${banner.focus}%` }}
        />
      ) : null}
      {media ? (
        overlap ? (
          <div
            className={cn(
              "relative -mt-16 rounded-full bg-background ring-4 ring-background",
              left && "ml-4",
            )}
          >
            {media}
          </div>
        ) : (
          media
        )
      ) : null}
      <div className={cn("flex flex-col gap-2", left && "w-full")}>
        <h1 className="break-words font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          {title}
        </h1>
        {verified ? (
          <p
            className={cn(
              "inline-flex items-center gap-1.5 text-sm font-medium text-foreground",
              !left && "mx-auto",
            )}
          >
            <BadgeCheck className="size-4" aria-hidden />
            Verified · {verified}
          </p>
        ) : null}
        {subtitle ? (
          <div
            className={cn(
              "max-w-sm whitespace-pre-line break-words text-base text-muted-foreground",
              !left && "mx-auto",
            )}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
    </header>
  );
}

/**
 * A page that isn't there. `what` gives the usual wording ("The link list was
 * removed…"); `title` and `body` replace it (/@name and /h/<code> say why).
 */
export function MissingPage({
  what = "page",
  title = "This page is not here",
  body,
}: {
  what?: string;
  title?: string;
  body?: string;
}) {
  return (
    <div className="stagger-in flex flex-col items-center gap-3 pt-16 text-center">
      <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">Identicuz</p>
      <h1 className="font-display text-4xl leading-tight tracking-display text-foreground">
        {title}
      </h1>
      <p className="max-w-sm text-base text-muted-foreground">
        {body ?? `The ${what} was removed or the address is wrong.`}
      </p>
    </div>
  );
}

/** The favicon's three finder squares, drawn small and in currentColor. */
export function MiniMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cn("size-3.5", className)} aria-hidden>
      <g fill="currentColor">
        <path d="M1 1h6v6H1zM2.5 2.5v3h3v-3z" fillRule="evenodd" />
        <path d="M9 1h6v6H9zM10.5 2.5v3h3v-3z" fillRule="evenodd" />
        <path d="M1 9h6v6H1zM2.5 10.5v3h3v-3z" fillRule="evenodd" />
        <rect x="9" y="9" width="2" height="2" />
        <rect x="13" y="9" width="2" height="2" />
        <rect x="11" y="11" width="2" height="2" />
        <rect x="9" y="13" width="2" height="2" />
        <rect x="13" y="13" width="2" height="2" />
      </g>
    </svg>
  );
}

/** A cover's hover zoom (on the image, or on its frame when it has a visible area). */
const COVER_ZOOM = "transition-transform duration-slow ease-out group-hover:scale-[1.03]";

/** A tappable card on a public page (`page-card`: the Plain card style restyles it). */
export const cardLinkClass =
  "page-card pressable group rounded-lg bg-card text-card-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export type { PageBlock, PageLink, PageSocial };

/** A tap on a link or profile: its id, and its position among the links (older pages). */
export type OpenHandler = (id: string, linkIndex?: number) => void;

function trackOpen(onOpen: OpenHandler | undefined, id: string, linkIndex?: number) {
  return {
    onClick: () => onOpen?.(id, linkIndex),
    onAuxClick: (event: MouseEvent) => {
      if (event.button === 1) onOpen?.(id, linkIndex);
    },
  };
}

/**
 * A Link Hub's content: the social row (under the bio or above the footer)
 * around its links, headers and texts.
 */
export function LinkHubContent({
  blocks,
  socials,
  socialsAt,
  layout,
  onLayoutChange,
  onOpen,
}: {
  blocks: readonly PageBlock[];
  socials: readonly PageSocial[];
  socialsAt: "top" | "bottom";
  layout: PageLayout;
  onLayoutChange: (layout: PageLayout) => void;
  onOpen?: OpenHandler;
}) {
  const row = socials.length > 0 ? <SocialRow socials={socials} onOpen={onOpen} /> : null;
  return (
    <>
      {socialsAt === "top" ? row : null}
      {blocks.some((block) => block.kind === "link") ? (
        <LinkListView
          blocks={blocks}
          layout={layout}
          onLayoutChange={onLayoutChange}
          onOpen={onOpen}
        />
      ) : (
        <BlockList blocks={blocks} />
      )}
      {socialsAt === "bottom" ? row : null}
    </>
  );
}

/** Round icon buttons for the creator's profiles, in the theme's own colors. */
export function SocialRow({
  socials,
  onOpen,
}: {
  socials: readonly PageSocial[];
  onOpen?: OpenHandler;
}) {
  const { align } = usePageTheme();
  return (
    <ul
      className={cn("flex flex-wrap gap-2", align === "left" ? "justify-start" : "justify-center")}
      aria-label="Social profiles"
    >
      {socials.map((social) => (
        <li key={social.id}>
          <a
            href={social.url}
            {...(social.platform === "email"
              ? {}
              : { target: "_blank", rel: "noopener noreferrer" })}
            {...trackOpen(onOpen, social.id)}
            aria-label={social.label}
            title={social.label}
            className="pressable flex size-11 items-center justify-center rounded-full bg-card text-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <SocialIcon platform={social.platform} />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Headers and texts on a page that has no links yet (only profiles). */
function BlockList({ blocks }: { blocks: readonly PageBlock[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block) =>
        block.kind === "link" ? null : <TextBlock key={block.id} block={block} />,
      )}
    </div>
  );
}

function TextBlock({ block }: { block: Extract<PageBlock, { kind: "header" | "text" }> }) {
  const { align } = usePageTheme();
  const alignment = align === "left" ? "text-left" : "text-center";
  if (block.kind === "header") {
    return (
      <h2
        className={cn(
          "break-words pt-3 font-display text-2xl leading-tight tracking-display text-foreground",
          alignment,
        )}
      >
        {block.text}
      </h2>
    );
  }
  return (
    <p className={cn("whitespace-pre-line break-words text-base text-muted-foreground", alignment)}>
      {block.text}
    </p>
  );
}

/**
 * A Link Hub's links (with any headers and texts between them) and the
 * List/Cover view switch. Stateless: the public page (routes/l/$id.tsx) owns
 * the visitor's choice; the studio preview shows the creator's layout.
 */
export function LinkListView({
  blocks,
  layout,
  onLayoutChange,
  onOpen,
}: {
  blocks: readonly PageBlock[];
  layout: PageLayout;
  onLayoutChange: (layout: PageLayout) => void;
  /** A link was opened (left or middle click). */
  onOpen?: OpenHandler;
}) {
  // Each link's position among the links, for pages loaded before item ids.
  const linkIndex = new Map(
    blocks.filter((block) => block.kind === "link").map((block, index) => [block.id, index]),
  );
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
              { value: "bento", label: "Bento view", Icon: LayoutDashboard },
            ] as const
          ).map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              onClick={() => onLayoutChange(value)}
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

      {layout === "bento" ? (
        <BentoLinks blocks={blocks} linkIndex={linkIndex} onOpen={onOpen} />
      ) : layout === "visual" ? (
        <ul className="grid grid-cols-2 gap-3">
          {blocks.map((block) =>
            block.kind !== "link" ? (
              <li key={block.id} className="col-span-2 min-w-0">
                <TextBlock block={block} />
              </li>
            ) : block.featured ? (
              <li key={block.id} className="col-span-2 min-w-0">
                <FeaturedLink
                  link={block}
                  wide
                  {...trackOpen(onOpen, block.id, linkIndex.get(block.id))}
                />
              </li>
            ) : (
              <li key={block.id} className="min-w-0">
                <CoverCard link={block} {...trackOpen(onOpen, block.id, linkIndex.get(block.id))} />
              </li>
            ),
          )}
        </ul>
      ) : (
        <ul className="flex flex-col gap-3">
          {blocks.map((block) =>
            block.kind !== "link" ? (
              <li key={block.id}>
                <TextBlock block={block} />
              </li>
            ) : block.featured ? (
              <li key={block.id}>
                <FeaturedLink
                  link={block}
                  {...trackOpen(onOpen, block.id, linkIndex.get(block.id))}
                />
              </li>
            ) : (
              <li key={block.id}>
                <a
                  href={block.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  {...trackOpen(onOpen, block.id, linkIndex.get(block.id))}
                  className={cn(
                    cardLinkClass,
                    "flex min-h-16 items-center justify-between gap-4 px-5 py-3",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-base font-medium">{block.label}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {linkHost(block.url)}
                    </span>
                  </span>
                  <ArrowBadge />
                </a>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}

type TrackProps = ReturnType<typeof trackOpen>;

/** The highlighted link: full width, on the theme's accent, with its cover if it has one. */
function FeaturedLink({
  link,
  wide = false,
  ...track
}: { link: PageLink; wide?: boolean } & TrackProps) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      {...track}
      className="pressable group flex flex-col overflow-hidden rounded-lg bg-primary text-primary-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {link.imageSrc ? (
        <span
          className={cn(
            "relative block w-full overflow-hidden",
            wide ? "aspect-[16/9]" : "aspect-[2/1]",
          )}
        >
          <CroppedImage
            src={link.imageSrc}
            crop={link.crop}
            ratio={link.ratio}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
            zoomClassName={COVER_ZOOM}
          />
        </span>
      ) : null}
      <span className="flex min-h-16 items-center justify-between gap-4 px-5 py-4">
        <span className="min-w-0">
          <span className="block truncate text-lg font-medium leading-snug">{link.label}</span>
          <span className="block truncate text-sm">{linkHost(link.url)}</span>
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary transition-transform duration-quick ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
          <ArrowUpRight className="size-4" aria-hidden />
        </span>
      </span>
    </a>
  );
}

function CoverCard({ link, ...track }: { link: PageLink } & TrackProps) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      {...track}
      className={cn(cardLinkClass, "flex h-full flex-col overflow-hidden")}
    >
      <span className="relative block aspect-[3/4] w-full overflow-hidden bg-well">
        {link.imageSrc ? (
          <CroppedImage
            src={link.imageSrc}
            crop={link.crop}
            ratio={link.ratio}
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
            zoomClassName={COVER_ZOOM}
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
          <span className="block truncate text-xs text-muted-foreground">{linkHost(link.url)}</span>
        </span>
        <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      </span>
    </a>
  );
}

/** `onPicture`: on a photo, the badge takes the page's color so it always shows. */
function ArrowBadge({ onPicture = false }: { onPicture?: boolean }) {
  return (
    <span
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full text-foreground transition-transform duration-quick ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5",
        onPicture ? "bg-background shadow-border" : "bg-well",
      )}
    >
      <ArrowUpRight className="size-4" aria-hidden />
    </span>
  );
}

// ---------- bento

/** A tile for the bento grid: what it asks for, and how it draws at the size it gets. */
type BentoItem = {
  key: string;
  kind: BentoKind;
  image: boolean;
  render: (shape: BentoShape) => ReactNode;
};

/**
 * Tiles of mixed sizes on four columns of square cells (lib/bento.ts places
 * them). The wrapper is a size container: cells are a quarter of its width,
 * with a fixed height where container units aren't supported.
 */
function BentoGrid({ items }: { items: readonly BentoItem[] }) {
  const tiles = packBento(items);
  return (
    <div className="page-bento-wrap">
      <ul className="page-bento grid grid-cols-4 gap-3">
        {items.map((item, index) => {
          const tile = tiles[index]!;
          return (
            <li
              key={item.key}
              className="flex min-w-0"
              style={{
                gridColumn: `${tile.col} / span ${tile.w}`,
                gridRow: `${tile.row} / span ${tile.h}`,
              }}
            >
              {item.render(tile.shape)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A Link Hub's links as bento tiles; headers and texts sit between the grids. */
function BentoLinks({
  blocks,
  linkIndex,
  onOpen,
}: {
  blocks: readonly PageBlock[];
  linkIndex: Map<string, number>;
  onOpen?: OpenHandler;
}) {
  const parts: ReactNode[] = [];
  let run: BentoItem[] = [];
  const flush = () => {
    if (run.length === 0) return;
    parts.push(<BentoGrid key={`grid-${run[0]!.key}`} items={run} />);
    run = [];
  };
  for (const block of blocks) {
    if (block.kind !== "link") {
      flush();
      parts.push(<TextBlock key={block.id} block={block} />);
      continue;
    }
    const track = trackOpen(onOpen, block.id, linkIndex.get(block.id));
    run.push({
      key: block.id,
      kind: block.featured ? "hero" : "auto",
      image: Boolean(block.imageSrc),
      render: (shape) =>
        shape === "hero" ? (
          <BentoHero link={block} {...track} />
        ) : (
          <BentoTile
            shape={shape}
            href={block.url}
            external
            label={block.label}
            detail={linkHost(block.url)}
            picture={
              block.imageSrc ? (
                <TilePicture src={block.imageSrc} crop={block.crop} ratio={block.ratio} />
              ) : (
                <Monogram text={block.label} />
              )
            }
            {...track}
          />
        ),
    });
  }
  flush();
  return <div className="flex flex-col gap-3">{parts}</div>;
}

/** A cover filling its frame, zooming a little on hover like the cover cards. */
function TilePicture({
  src,
  crop,
  ratio,
}: {
  src: string;
  crop?: ImageCrop | null;
  ratio?: number | null;
}) {
  return (
    <CroppedImage
      src={src}
      crop={crop}
      ratio={ratio}
      loading="lazy"
      className="absolute inset-0 size-full object-cover"
      zoomClassName={COVER_ZOOM}
    />
  );
}

/** A link without a cover: its first letter, in the page's title font. */
function Monogram({ text }: { text: string }) {
  return (
    <span
      className="absolute inset-0 flex items-center justify-center font-display text-[clamp(1.75rem,40cqi,4rem)] leading-none text-foreground/80"
      aria-hidden
    >
      {text.charAt(0).toUpperCase()}
    </span>
  );
}

/** An icon standing in for a picture (call, email, a website without a cover). */
function TileIcon({
  children,
  large = false,
  badge,
}: {
  children: ReactNode;
  large?: boolean;
  /** On the circle's corner: a phone number's flag. */
  badge?: ReactNode;
}) {
  return (
    <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
      <span
        className={cn(
          "relative flex items-center justify-center rounded-full bg-background text-foreground shadow-border",
          large ? "size-16 [&_svg]:size-7" : "size-10 [&_svg]:size-5",
        )}
      >
        {children}
        {badge}
      </span>
    </span>
  );
}

type TileTarget = {
  href: string;
  external?: boolean;
  download?: boolean;
  onClick?: () => void;
  onAuxClick?: (event: MouseEvent) => void;
};

function targetProps({ href, external, download, onClick, onAuxClick }: TileTarget) {
  return {
    href,
    ...(external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
    ...(download ? { download: true } : {}),
    onClick,
    onAuxClick,
  };
}

/** The tile shapes that show their picture edge to edge. */
function isBig(shape: BentoShape): boolean {
  return shape === "large" || shape === "wide" || shape === "hero";
}

/**
 * One bento tile on the page's card style. Square and wide tiles show the
 * picture edge to edge with the label on a chip of the page's own color
 * (readable over any photo, and on outline or plain cards too); short tiles
 * put a square picture beside the label.
 */
function BentoTile({
  shape,
  label,
  detail,
  picture,
  multiline = false,
  wrapDetail = false,
  note,
  ...target
}: TileTarget & {
  shape: BentoShape;
  label: string;
  detail: string;
  /** Read after the detail, not shown (a number's country, shown as its flag). */
  note?: string;
  picture: ReactNode;
  /** Show every line of the detail (an address). */
  multiline?: boolean;
  /** Let a short tile's detail take a second line (a phone number, an email). */
  wrapDetail?: boolean;
}) {
  if (isBig(shape)) {
    return (
      <a
        {...targetProps(target)}
        className={cn(cardLinkClass, "relative flex w-full flex-col justify-end overflow-hidden")}
      >
        <span className="absolute inset-0 overflow-hidden bg-well [container-type:inline-size]">
          {picture}
        </span>
        {target.external ? (
          <span className="absolute right-2.5 top-2.5">
            <ArrowBadge onPicture />
          </span>
        ) : null}
        <span className="relative m-2.5 flex min-w-0 max-w-[calc(100%-1.25rem)] flex-col self-start rounded-md bg-background px-3 py-2 text-foreground shadow-border">
          <span className="line-clamp-2 break-words font-display text-lg leading-tight tracking-display">
            {label}
          </span>
          <span
            className={cn(
              "text-xs text-muted-foreground",
              multiline ? "whitespace-pre-line break-words" : "truncate",
            )}
          >
            {detail}
            {note ? (
              // A country name from Intl: the server and browser may word it differently.
              <span className="sr-only" suppressHydrationWarning>{`, ${note}`}</span>
            ) : null}
          </span>
        </span>
      </a>
    );
  }
  return (
    <a
      {...targetProps(target)}
      className={cn(cardLinkClass, "flex w-full items-stretch overflow-hidden")}
    >
      {/* Square where there's room; on a phone it narrows so the label keeps whole words. */}
      <span className="relative aspect-square h-full max-w-[38%] shrink-0 overflow-hidden bg-well [container-type:inline-size]">
        {picture}
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 px-3">
        <span className="line-clamp-2 hyphens-auto break-words text-sm font-medium leading-snug">
          {label}
        </span>
        <span
          className={cn(
            "text-xs text-muted-foreground",
            wrapDetail ? "line-clamp-2 [overflow-wrap:anywhere]" : "truncate",
          )}
        >
          {detail}
          {note ? (
            // A country name from Intl: the server and browser may word it differently.
            <span className="sr-only" suppressHydrationWarning>{`, ${note}`}</span>
          ) : null}
        </span>
      </span>
      {shape === "full" && target.external ? (
        <span className="flex items-center pr-3">
          <ArrowBadge />
        </span>
      ) : null}
    </a>
  );
}

/** The highlighted link across the grid, on the theme's accent like in the list. */
function BentoHero({ link, ...track }: { link: PageLink } & TrackProps) {
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      {...track}
      className="pressable group flex w-full flex-col overflow-hidden rounded-lg bg-primary text-primary-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {link.imageSrc ? (
        <span className="relative min-h-0 flex-1 overflow-hidden">
          <TilePicture src={link.imageSrc} crop={link.crop} ratio={link.ratio} />
        </span>
      ) : (
        <span className="flex min-h-0 flex-1 items-end px-5 pt-5">
          <span className="line-clamp-2 break-words font-display text-3xl leading-tight tracking-display">
            {link.label}
          </span>
        </span>
      )}
      <span className="flex items-center justify-between gap-4 px-5 py-3">
        <span className="min-w-0">
          {link.imageSrc ? (
            <span className="block truncate text-lg font-medium leading-snug">{link.label}</span>
          ) : null}
          <span className="block truncate text-sm">{linkHost(link.url)}</span>
        </span>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary transition-transform duration-quick ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5">
          <ArrowUpRight className="size-4" aria-hidden />
        </span>
      </span>
    </a>
  );
}

/**
 * Streets drawn from the page's own colors behind an address: a picture of
 * a map without asking a map service for one (nothing loads from elsewhere).
 */
function MapPattern() {
  return (
    <svg
      aria-hidden
      className="absolute inset-0 size-full text-foreground"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 400 200"
    >
      <rect width="400" height="200" fill="var(--color-well)" />
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <g strokeOpacity="0.1" strokeWidth="2">
          <path d="M0 40h400M0 92h400M0 150h400M48 0v200M128 0v200M214 0v200M300 0v200M362 0v200" />
          <path d="M0 120l140-120M180 200l220-150" />
        </g>
        <g strokeOpacity="0.22" strokeWidth="7">
          <path d="M-10 172C80 150 120 70 210 64s150 40 200-10" />
          <path d="M256 -10c-10 70 10 140 60 220" />
        </g>
      </g>
      <g fill="currentColor" fillOpacity="0.06">
        <rect x="60" y="50" width="56" height="32" rx="4" />
        <rect x="226" y="100" width="62" height="40" rx="4" />
        <rect x="312" y="12" width="40" height="20" rx="4" />
      </g>
    </svg>
  );
}

/**
 * A number's call link: the full international number when it could be read,
 * so a visitor abroad reaches it too; otherwise the digits as written.
 */
function telHref(phone: { value: string; tel?: string }): string {
  return `tel:${phone.tel ?? phone.value.replace(/[^\d+]/g, "")}`;
}

/** The contact page's call, email, website, address and links as bento tiles. */
function ContactBento({
  contact,
  saveHref,
  onAction,
  onOpen,
}: {
  contact: ContactView;
  saveHref?: string;
  onAction?: (action: ContactAction) => void;
  onOpen?: OpenHandler;
}) {
  const manyPhones = contact.phones.length > 1;
  const manyEmails = contact.emails.length > 1;
  const act = (action: ContactAction) => ({
    onClick: () => onAction?.(action),
    onAuxClick: (event: MouseEvent) => {
      if (event.button === 1) onAction?.(action);
    },
  });
  const items: BentoItem[] = [
    {
      key: "save",
      kind: "auto",
      image: Boolean(contact.photoSrc),
      render: (shape) => (
        <SaveTile
          shape={shape}
          photoSrc={contact.photoSrc}
          photoCrop={contact.photoCrop}
          photoRatio={contact.photoRatio}
          href={saveHref}
          {...act("save")}
        />
      ),
    },
    ...contact.phones.map((phone, index): BentoItem => ({
      key: `phone-${index}`,
      kind: "auto",
      image: false,
      render: (shape) => (
        <BentoTile
          shape={shape}
          href={telHref(phone)}
          label={contactRowLabel("Call", phone.label, manyPhones)}
          detail={phone.value}
          note={phone.country ? countryName(phone.country) : undefined}
          wrapDetail
          picture={
            <TileIcon
              large={isBig(shape)}
              badge={
                phone.country ? <FlagBadge code={phone.country} ring="ring-background" /> : null
              }
            >
              <Phone />
            </TileIcon>
          }
          {...act("call")}
        />
      ),
    })),
    ...contact.emails.map((email, index): BentoItem => ({
      key: `email-${index}`,
      kind: "auto",
      image: false,
      render: (shape) => (
        <BentoTile
          shape={shape}
          href={`mailto:${email.value}`}
          label={contactRowLabel("Email", email.label, manyEmails)}
          detail={email.value}
          wrapDetail
          picture={
            <TileIcon large={isBig(shape)}>
              <Mail />
            </TileIcon>
          }
          {...act("email")}
        />
      ),
    })),
  ];
  if (contact.website) {
    const website = contact.website;
    const cover = contact.websiteImageSrc;
    items.push({
      key: "website",
      kind: "auto",
      image: Boolean(cover),
      render: (shape) => (
        <BentoTile
          shape={shape}
          href={website}
          external
          label="Website"
          detail={linkHost(website)}
          picture={
            cover ? (
              <TilePicture src={cover} crop={contact.websiteCrop} ratio={contact.websiteRatio} />
            ) : (
              <TileIcon large={isBig(shape)}>
                <Globe />
              </TileIcon>
            )
          }
          {...act("website")}
        />
      ),
    });
  }
  if (contact.address) {
    const address = contact.address;
    items.push({
      key: "address",
      // Across the grid, two cells tall: room for three lines over the map.
      kind: "hero",
      image: true,
      render: () => (
        <BentoTile
          shape="wide"
          href={mapsUrl(address)}
          external
          multiline
          label="Open in Maps"
          detail={address}
          picture={
            <>
              <MapPattern />
              <span className="absolute inset-x-0 top-[38%] flex justify-center" aria-hidden>
                <span className="flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-border">
                  <MapPin className="size-5" />
                </span>
              </span>
            </>
          }
          {...act("map")}
        />
      ),
    });
  }
  for (const link of contact.links) {
    items.push({
      key: link.id,
      kind: "auto",
      image: Boolean(link.imageSrc),
      render: (shape) => (
        <BentoTile
          shape={shape}
          href={link.url}
          external
          label={link.label}
          detail={linkHost(link.url)}
          picture={
            link.imageSrc ? (
              <TilePicture src={link.imageSrc} crop={link.crop} ratio={link.ratio} />
            ) : (
              <Monogram text={link.label} />
            )
          }
          {...trackOpen(onOpen, link.id)}
        />
      ),
    });
  }
  return <BentoGrid items={items} />;
}

/**
 * "Save contact" as a tile: the contact's photo with the label on a chip, or
 * the page's accent with the icon when there is no photo.
 */
function SaveTile({
  shape,
  photoSrc,
  photoCrop,
  photoRatio,
  href,
  onClick,
  onAuxClick,
}: {
  shape: BentoShape;
  photoSrc: string | null;
  photoCrop?: ImageCrop;
  photoRatio?: number;
  href?: string;
  onClick: () => void;
  onAuxClick: (event: MouseEvent) => void;
}) {
  if (photoSrc) {
    return (
      <BentoTile
        shape={shape}
        href={href ?? ""}
        download
        label="Save contact"
        detail="Add to your contacts"
        picture={<TilePicture src={photoSrc} crop={photoCrop} ratio={photoRatio} />}
        onClick={onClick}
        onAuxClick={onAuxClick}
      />
    );
  }
  const big = isBig(shape);
  return (
    <a
      href={href}
      download
      onClick={onClick}
      onAuxClick={onAuxClick}
      className={cn(
        "pressable group flex w-full overflow-hidden rounded-lg bg-primary text-primary-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        big ? "flex-col justify-between p-4" : "items-center gap-3 px-4",
      )}
    >
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary",
          big ? "size-12" : "size-9",
        )}
      >
        <UserRoundPlus className={big ? "size-6" : "size-4"} aria-hidden />
      </span>
      <span className="min-w-0">
        <span
          className={cn(
            "block break-words leading-tight",
            big ? "font-display text-2xl tracking-display" : "text-sm font-medium",
          )}
        >
          Save contact
        </span>
        {big ? <span className="block text-xs">Add to your contacts</span> : null}
      </span>
    </a>
  );
}

/** A contact's portrait: always round, filling the circle (or showing the chosen area whole). */
export function ContactPhoto({
  src,
  crop,
  ratio,
}: {
  src: string;
  crop?: ImageCrop | null;
  ratio?: number | null;
}) {
  return (
    <span className="relative flex size-28 overflow-hidden rounded-full bg-well shadow-border sm:size-32">
      <CroppedImage src={src} crop={crop} ratio={ratio} className="block size-full object-cover" />
    </span>
  );
}

/**
 * A contact page's content, shared by the public page and the studio
 * preview: the heading (photo, logo or initials; pronouns; "title ·
 * organization"), an optional note, then the details and Save contact.
 */
export function ContactPageBody({
  view,
  banner = null,
  saveHref,
  onAction,
  onOpen,
  verified = null,
}: {
  view: ContactView;
  banner?: PageBannerImage | null;
  /** The vCard download; absent in the studio preview. */
  saveHref?: string;
  /** The company the owner is verified as: a badge under the name. */
  verified?: string | null;
  onAction?: (action: ContactAction) => void;
  onOpen?: OpenHandler;
}) {
  const { align } = usePageTheme();
  const media = view.photoSrc ? (
    <ContactPhoto src={view.photoSrc} crop={view.photoCrop} ratio={view.photoRatio} />
  ) : view.logoSrc ? (
    <LogoCard src={view.logoSrc} />
  ) : (
    <MonogramCard text={view.name} />
  );
  // With a photo leading, the logo shows small beside the organization.
  const smallLogo =
    view.photoSrc && view.logoSrc ? (
      <img
        src={view.logoSrc}
        alt=""
        className="mr-1.5 inline-block h-5 w-auto max-w-16 object-contain align-[-0.3em]"
      />
    ) : null;
  const role = [view.jobTitle, view.org].filter(Boolean).join(" · ");
  const subtitle =
    view.pronouns || view.jobTitle || smallLogo ? (
      <>
        {view.pronouns ? <span className="block text-sm">{view.pronouns}</span> : null}
        {role || smallLogo ? (
          <span className="block">
            {smallLogo}
            {role}
          </span>
        ) : null}
      </>
    ) : (
      view.org || undefined
    );
  return (
    <>
      <PageHeading
        title={view.name}
        verified={verified}
        subtitle={subtitle}
        media={media}
        banner={banner}
        round={Boolean(view.photoSrc)}
      />
      {view.note ? (
        <p
          className={cn(
            "whitespace-pre-line break-words text-base text-muted-foreground",
            align === "left" ? "text-left" : "text-center",
          )}
        >
          {view.note}
        </p>
      ) : null}
      <ContactDetails contact={view} saveHref={saveHref} onAction={onAction} onOpen={onOpen} />
    </>
  );
}

/** A contact page's call / email / website / address / link rows, profiles, and Save contact. */
export function ContactDetails({
  contact,
  saveHref,
  onAction,
  onOpen,
}: {
  contact: ContactView;
  /** The vCard download; absent in the studio preview. */
  saveHref?: string;
  onAction?: (action: ContactAction) => void;
  /** An extra link or a profile was opened (by its item id). */
  onOpen?: OpenHandler;
}) {
  if (contact.layout === "bento") {
    return (
      <>
        <ContactBento contact={contact} saveHref={saveHref} onAction={onAction} onOpen={onOpen} />
        {contact.socials.length > 0 ? (
          <SocialRow socials={contact.socials} onOpen={onOpen} />
        ) : null}
      </>
    );
  }
  const manyPhones = contact.phones.length > 1;
  const manyEmails = contact.emails.length > 1;
  return (
    <>
      <div className="flex flex-col gap-3">
        {contact.phones.map((phone, index) => (
          <ContactRow
            key={`phone-${index}`}
            href={telHref(phone)}
            icon={<Phone className="size-4" aria-hidden />}
            badge={phone.country}
            label={contactRowLabel("Call", phone.label, manyPhones)}
            value={phone.value}
            onOpen={() => onAction?.("call")}
          />
        ))}
        {contact.emails.map((email, index) => (
          <ContactRow
            key={`email-${index}`}
            href={`mailto:${email.value}`}
            icon={<Mail className="size-4" aria-hidden />}
            label={contactRowLabel("Email", email.label, manyEmails)}
            value={email.value}
            onOpen={() => onAction?.("email")}
          />
        ))}
        {contact.website ? (
          <ContactRow
            href={contact.website}
            external
            icon={<Globe className="size-4" aria-hidden />}
            label="Website"
            value={linkHost(contact.website)}
            onOpen={() => onAction?.("website")}
          />
        ) : null}
        {contact.address ? (
          <ContactRow
            href={mapsUrl(contact.address)}
            external
            multiline
            icon={<MapPin className="size-4" aria-hidden />}
            label="Open in Maps"
            value={contact.address}
            onOpen={() => onAction?.("map")}
          />
        ) : null}
        {contact.links.map((link) => (
          <ContactRow
            key={link.id}
            href={link.url}
            external
            icon={<Link2 className="size-4" aria-hidden />}
            label={link.label}
            value={linkHost(link.url)}
            onOpen={() => onOpen?.(link.id)}
          />
        ))}
      </div>

      {contact.socials.length > 0 ? <SocialRow socials={contact.socials} onOpen={onOpen} /> : null}

      <Button asChild size="lg" className="w-full">
        <a href={saveHref} download onClick={() => onAction?.("save")}>
          <UserRoundPlus />
          Save contact
        </a>
      </Button>
    </>
  );
}

function ContactRow({
  href,
  icon,
  badge,
  label,
  value,
  external = false,
  multiline = false,
  onOpen,
}: {
  href: string;
  icon: ReactNode;
  /** A country code: its flag on the icon's corner, its name read after the value. */
  badge?: string;
  label: string;
  value: string;
  external?: boolean;
  /** Show every line (an address) instead of truncating to one. */
  multiline?: boolean;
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
      <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
        {icon}
        {badge ? <FlagBadge code={badge} ring="ring-card" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-medium uppercase tracking-mark text-muted-foreground">
          {label}
        </span>
        <span
          className={cn(
            "block text-base font-medium",
            multiline ? "whitespace-pre-line break-words" : "truncate",
          )}
        >
          {value}
          {badge ? (
            // A country name from Intl: the server and browser may word it differently.
            <span className="sr-only" suppressHydrationWarning>{`, ${countryName(badge)}`}</span>
          ) : null}
        </span>
      </span>
      {external ? (
        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </a>
  );
}
