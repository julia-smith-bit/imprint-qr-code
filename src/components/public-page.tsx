import type { MouseEvent, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BadgeCheck,
  Globe,
  LayoutGrid,
  Link2,
  Mail,
  MapPin,
  Phone,
  Rows3,
  UserRoundPlus,
} from "lucide-react";
import { ThemeScope } from "@/components/page-theme";
import { DEFAULT_RESOLVED, usePageTheme } from "@/components/page-theme-context";
import { SocialIcon } from "@/components/social-icon";
import { Button } from "@/components/ui/button";
import type { ContactAction } from "@/lib/analytics";
import { contactRowLabel, type ContactView } from "@/lib/contact-page";
import { linkHost, mapsUrl, type PageLayout } from "@/lib/creations";
import { imageSrc } from "@/lib/images";
import type { PageBlock, PageLink, PageSocial } from "@/lib/link-hub";
import type { BannerFocus, ResolvedPhoto, ResolvedTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Layout shared by every public page a QR code opens (/l/… and /c/…), in its theme. */
export function PublicPageShell({
  theme = DEFAULT_RESOLVED,
  children,
}: {
  theme?: ResolvedTheme;
  children: ReactNode;
}) {
  // Framed photos stay in the heading; a banner or whole-page photo is drawn here.
  const photo = theme.photo && theme.photo.display !== "framed" ? theme.photo : null;
  return (
    <ThemeScope theme={theme} document className={cn("min-h-dvh", photo && "relative isolate")}>
      {photo ? <PagePhoto photo={photo} src={imageSrc(photo.imageId)} /> : null}
      <main className="page-shell mx-auto flex w-full max-w-md flex-col">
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
  const position = { objectPosition: `center ${photo.focus}%` };
  if (photo.display === "page") {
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
      <img src={src} alt="" fetchPriority="high" style={position} />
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

export function PublicPageFooter() {
  const { branding } = usePageTheme();
  return (
    <footer className="mt-auto flex flex-col items-center gap-3 pt-12">
      {branding ? <PoweredBy /> : null}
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
        <img src={src} alt="" className="block max-h-full max-w-full object-contain" />
      </span>
    );
  }
  if (media === "plain") {
    return (
      <img
        src={src}
        alt=""
        className="block h-auto max-h-24 w-auto max-w-[min(16rem,100%)] object-contain sm:max-h-28"
      />
    );
  }
  return (
    <span className="inline-flex max-w-full items-center justify-center rounded-2xl bg-card p-4 shadow-border">
      <img
        src={src}
        alt=""
        className="block h-auto max-h-24 w-auto max-w-[min(16rem,100%)] object-contain sm:max-h-28"
      />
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

/** A photo across the top of the page. Text never sits on it. */
export type PageBannerImage = { src: string; focus: BannerFocus };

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
      {banner ? (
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

export function MissingPage({ what }: { what: string }) {
  return (
    <div className="stagger-in flex flex-col items-center gap-3 pt-16 text-center">
      <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">Identicuz</p>
      <h1 className="font-display text-4xl leading-tight tracking-display text-foreground">
        This page is not here
      </h1>
      <p className="max-w-sm text-base text-muted-foreground">
        The {what} was removed or the address is wrong.
      </p>
    </div>
  );
}

export function PoweredBy({ className }: { className?: string }) {
  return (
    <Link
      to="/"
      className={cn(
        "pressable inline-flex min-h-10 items-center gap-2 rounded-full bg-card px-4 text-xs font-medium text-muted-foreground shadow-border hover:text-foreground hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <MiniMark />
      Powered by <span className="text-foreground">Identicuz</span>
    </Link>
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

      {layout === "visual" ? (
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
          <img
            src={link.imageSrc}
            alt=""
            loading="lazy"
            className="absolute inset-0 size-full object-cover transition-transform duration-slow ease-out group-hover:scale-[1.03]"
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
          <img
            src={link.imageSrc}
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
          <span className="block truncate text-xs text-muted-foreground">{linkHost(link.url)}</span>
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

/** A contact's portrait: always round, filling the circle. */
export function ContactPhoto({ src }: { src: string }) {
  return (
    <span className="flex size-28 overflow-hidden rounded-full bg-well shadow-border sm:size-32">
      <img src={src} alt="" className="block size-full object-cover" />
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
}: {
  view: ContactView;
  banner?: PageBannerImage | null;
  /** The vCard download; absent in the studio preview. */
  saveHref?: string;
  onAction?: (action: ContactAction) => void;
  onOpen?: OpenHandler;
}) {
  const { align } = usePageTheme();
  const media = view.photoSrc ? (
    <ContactPhoto src={view.photoSrc} />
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
  const manyPhones = contact.phones.length > 1;
  const manyEmails = contact.emails.length > 1;
  return (
    <>
      <div className="flex flex-col gap-3">
        {contact.phones.map((phone, index) => (
          <ContactRow
            key={`phone-${index}`}
            href={`tel:${phone.value.replace(/[^\d+]/g, "")}`}
            icon={<Phone className="size-4" aria-hidden />}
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
  label,
  value,
  external = false,
  multiline = false,
  onOpen,
}: {
  href: string;
  icon: ReactNode;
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
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
        {icon}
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
        </span>
      </span>
      {external ? (
        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      ) : null}
    </a>
  );
}
