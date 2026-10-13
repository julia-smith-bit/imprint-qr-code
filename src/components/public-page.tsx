import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

/** Layout shared by every public page a QR code opens (/l/… and /c/…). */
export function PublicPageShell({ children }: { children: ReactNode }) {
  return (
    <main className="page-shell mx-auto flex w-full max-w-md flex-col">
      {children}
      <footer className="mt-auto flex flex-col items-center gap-3 pt-12">
        <PoweredBy />
        <p className="text-center text-xs text-muted-foreground">
          Visits are counted anonymously, without cookies.
        </p>
      </footer>
    </main>
  );
}

export function imageSrc(id: string): string {
  return `/i/${id}`;
}

/**
 * The creator's logo on a card that takes the logo's own shape: wide
 * wordmarks stay wide, square marks stay square, nothing is cropped.
 */
export function LogoCard({ imageId }: { imageId: string }) {
  return (
    <span className="inline-flex max-w-full items-center justify-center rounded-2xl bg-card p-4 shadow-border">
      <img
        src={imageSrc(imageId)}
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
