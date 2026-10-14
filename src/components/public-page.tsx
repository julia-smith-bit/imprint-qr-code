import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Globe,
  LayoutGrid,
  Mail,
  Phone,
  Rows3,
  UserRoundPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ContactAction } from "@/lib/analytics";
import { linkHost, type ContactData, type PageLayout } from "@/lib/creations";
import { cn } from "@/lib/utils";

/** Layout shared by every public page a QR code opens (/l/… and /c/…). */
export function PublicPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="page-shell mx-auto flex w-full max-w-md flex-col">
      {children}
      <PublicPageFooter />
    </main>
  );
}

export function PublicPageFooter() {
  return (
    <footer className="mt-auto flex flex-col items-center gap-3 pt-12">
      <PoweredBy />
      <p className="text-center text-xs text-muted-foreground">
        Visits are counted anonymously, without cookies.
      </p>
    </footer>
  );
}

export function imageSrc(id: string): string {
  return `/i/${id}`;
}

/**
 * The creator's logo on a card that takes the logo's own shape: wide
 * wordmarks stay wide, square marks stay square, nothing is cropped.
 * `src` shows an image that isn't stored yet (the studio's live preview).
 */
export function LogoCard(props: { imageId: string } | { src: string }) {
  return (
    <span className="inline-flex max-w-full items-center justify-center rounded-2xl bg-card p-4 shadow-border">
      <img
        src={"src" in props ? props.src : imageSrc(props.imageId)}
        alt=""
        className="block h-auto max-h-24 w-auto max-w-[min(16rem,100%)] object-contain sm:max-h-28"
      />
    </span>
  );
}

/** Stand-in for a missing logo: initials on the same card. */
export function MonogramCard({ text }: { text: string }) {
  const initials =
    text
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "·";
  return (
    <span
      className="flex size-20 items-center justify-center rounded-2xl bg-card font-display text-4xl leading-none text-foreground shadow-border"
      aria-hidden
    >
      {initials}
    </span>
  );
}

export function PageHeading({
  title,
  subtitle,
  media,
}: {
  title: string;
  subtitle?: ReactNode;
  media: ReactNode;
}) {
  return (
    <header className="flex flex-col items-center gap-5 text-center">
      {media}
      <div className="flex flex-col gap-2">
        <h1 className="break-words font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          {title}
        </h1>
        {subtitle ? (
          <div className="mx-auto max-w-sm whitespace-pre-line break-words text-base text-muted-foreground">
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
      <p className="text-xs font-medium uppercase tracking-mark text-muted-foreground">
        Imprint
      </p>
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
      Powered by <span className="text-foreground">Imprint</span>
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

export const cardLinkClass =
  "pressable group rounded-lg bg-card text-card-foreground shadow-border hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/** A link as a Link Hub shows it; `imageSrc` is its cover, if any. */
export type PageLink = { label: string; url: string; imageSrc: string | null };

/**
 * A Link Hub's links with the List/Cover view switch. Stateless: the public
 * page (routes/l/$id.tsx) owns the visitor's choice; the studio preview shows
 * the creator's layout.
 */
export function LinkListView({
  links,
  layout,
  onLayoutChange,
  onOpen,
}: {
  links: readonly PageLink[];
  layout: PageLayout;
  onLayoutChange: (layout: PageLayout) => void;
  /** A link was opened (left or middle click), by its position. */
  onOpen?: (index: number) => void;
}) {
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
          {links.map((link, index) => (
            <li key={`${link.url}-${index}`} className="min-w-0">
              <CoverCard link={link} onOpen={() => onOpen?.(index)} />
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
                onClick={() => onOpen?.(index)}
                onAuxClick={(event) => {
                  if (event.button === 1) onOpen?.(index);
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

function CoverCard({ link, onOpen }: { link: PageLink; onOpen: () => void }) {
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

/** A contact page's call / email / website rows and its Save contact button. */
export function ContactDetails({
  contact,
  saveHref,
  onAction,
}: {
  contact: ContactData;
  /** The vCard download; absent in the studio preview. */
  saveHref?: string;
  onAction?: (action: ContactAction) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-3">
        {contact.phone ? (
          <ContactRow
            href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}
            icon={<Phone className="size-4" aria-hidden />}
            label="Call"
            value={contact.phone}
            onOpen={() => onAction?.("call")}
          />
        ) : null}
        {contact.email ? (
          <ContactRow
            href={`mailto:${contact.email}`}
            icon={<Mail className="size-4" aria-hidden />}
            label="Email"
            value={contact.email}
            onOpen={() => onAction?.("email")}
          />
        ) : null}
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
      </div>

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
