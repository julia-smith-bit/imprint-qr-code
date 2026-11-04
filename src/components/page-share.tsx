import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Download, Mail, QrCode, Share } from "lucide-react";
import { ThemeScope } from "@/components/page-theme";
import { usePageTheme } from "@/components/page-theme-context";
import { SocialIcon } from "@/components/social-icon";
import { qrUrl, type ShareChannel } from "@/lib/analytics";
import { composeQrPng, saveBlob } from "@/lib/qr-client";
import { dataUrlToPngBlob } from "@/lib/qr";
import { cn } from "@/lib/utils";

/** The page's own address, without the scan marker, tags or a hash. */
export function sharedPageUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/** Phones and tablets: where the system share sheet is the natural way to share. */
export function prefersSystemShare(): boolean {
  return typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
}

/**
 * Opens the system share sheet. Resolves true when the page was shared,
 * false when the visitor cancelled; throws when the browser refused.
 */
export async function systemShare(title: string, url: string): Promise<boolean> {
  try {
    await navigator.share({ title, text: `${title} · on Identicuz`, url });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return false;
    throw error;
  }
}

const ROW =
  "pressable flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** One app to share to: where it opens, with the page's address in it. */
function appLinks(title: string, url: string) {
  const text = `${title} · on Identicuz`;
  const enc = encodeURIComponent;
  return [
    {
      channel: "whatsapp" as const,
      label: "WhatsApp",
      href: `https://wa.me/?text=${enc(`${text} ${url}`)}`,
      icon: <SocialIcon platform="whatsapp" className="size-4" />,
    },
    {
      channel: "x" as const,
      label: "X",
      href: `https://x.com/intent/post?url=${enc(url)}&text=${enc(text)}`,
      icon: <SocialIcon platform="x" className="size-4" />,
    },
    {
      channel: "linkedin" as const,
      label: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`,
      icon: <SocialIcon platform="linkedin" className="size-4" />,
    },
    {
      channel: "facebook" as const,
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`,
      icon: <SocialIcon platform="facebook" className="size-4" />,
    },
    {
      channel: "email" as const,
      label: "Email",
      href: `mailto:?subject=${enc(title)}&body=${enc(`${text}\n${url}`)}`,
      icon: <Mail className="size-4" aria-hidden />,
    },
  ];
}

function RowIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
      {children}
    </span>
  );
}

/**
 * The share menu (where there's no system share sheet, or after "More"):
 * copy the link, show the page's QR code, or open an app. Drawn in the
 * page's theme. `onShare` counts each way it was shared.
 */
export function ShareMenu({
  title,
  url,
  onShare,
  framed = true,
}: {
  title: string;
  url: string;
  onShare: (channel: ShareChannel) => void;
  /** Its own card (a popover); inside the bottom sheet the sheet is the card. */
  framed?: boolean;
}) {
  const theme = usePageTheme();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [canShare, setCanShare] = useState(false);

  useEffect(() => setCanShare(typeof navigator.share === "function"), []);

  useEffect(() => {
    if (!showQr || qr) return;
    let cancelled = false;
    void composeQrPng({
      text: qrUrl(url),
      fg: theme.qr.fg,
      bg: theme.qr.bg,
      size: 480,
      level: "M",
    }).then((png) => {
      if (!cancelled) setQr(png);
    });
    return () => {
      cancelled = true;
    };
  }, [showQr, qr, url, theme.qr.fg, theme.qr.bg]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setCopyFailed(false);
      onShare("copy");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <ThemeScope
      theme={theme}
      className={cn(
        "flex flex-col gap-1 bg-background p-2 text-foreground",
        framed && "rounded-2xl shadow-border-hover",
      )}
    >
      <div className="flex flex-col px-3 pb-1 pt-2">
        <p className="font-display text-xl leading-tight tracking-display">Share this page</p>
        <p className="truncate text-xs text-muted-foreground">{title}</p>
      </div>
      <button type="button" className={ROW} onClick={() => void copy()}>
        <RowIcon>
          {copied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
        </RowIcon>
        <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
      </button>
      {copyFailed ? (
        <input
          readOnly
          value={url}
          aria-label="Page address"
          onFocus={(event) => event.currentTarget.select()}
          autoFocus
          className="mx-3 h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
        />
      ) : null}
      <button
        type="button"
        className={ROW}
        aria-expanded={showQr}
        onClick={() => {
          if (!showQr) onShare("qr");
          setShowQr((open) => !open);
        }}
      >
        <RowIcon>
          <QrCode className="size-4" aria-hidden />
        </RowIcon>
        {showQr ? "Hide QR code" : "Show QR code"}
      </button>
      {showQr ? (
        <div className="flex flex-col items-center gap-2 px-3 pb-2">
          <span
            className="flex aspect-square w-44 items-center justify-center overflow-hidden rounded-lg shadow-border"
            style={{ backgroundColor: theme.qr.bg }}
          >
            {qr ? <img src={qr} alt={`QR code for ${title}`} className="block size-full" /> : null}
          </span>
          <button
            type="button"
            disabled={!qr}
            onClick={() => qr && saveBlob(dataUrlToPngBlob(qr), "page-qr-code.png")}
            className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground disabled:opacity-60"
          >
            <Download className="size-4" aria-hidden />
            Download
          </button>
        </div>
      ) : null}
      <div className="my-1 h-px bg-border" aria-hidden />
      {appLinks(title, url).map((app) => (
        <a
          key={app.channel}
          href={app.href}
          target={app.channel === "email" ? undefined : "_blank"}
          rel="noopener noreferrer"
          onClick={() => onShare(app.channel)}
          className={ROW}
        >
          <RowIcon>{app.icon}</RowIcon>
          {app.label}
        </a>
      ))}
      {canShare ? (
        <button
          type="button"
          className={cn(ROW)}
          onClick={() =>
            void systemShare(title, url)
              .then((shared) => shared && onShare("native"))
              .catch(() => {})
          }
        >
          <RowIcon>
            <Share className="size-4" aria-hidden />
          </RowIcon>
          More…
        </button>
      ) : null}
    </ThemeScope>
  );
}
