import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useMotionValue, useReducedMotion } from "motion/react";
import { Share } from "lucide-react";
import { ShareMenu, prefersSystemShare, sharedPageUrl, systemShare } from "@/components/page-share";
import { MiniMark } from "@/components/public-page";
import { StudioMotion } from "@/components/studio/motion-provider";
import { DockFace, DockItem, dockItemClass } from "@/components/studio/studio-dock";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { Popover } from "@/components/ui/popover";
import { usePageTheme } from "@/components/page-theme-context";
import type { ShareChannel } from "@/lib/analytics";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";

type BarProps = {
  title: string;
  /** Counts a share (left out in the preview). */
  onShare?: (channel: ShareChannel) => void;
};

/**
 * A public page's Identicuz mark (to the home page, later the landing page)
 * and Share. On phones they sit in the top corners; from 640px wide they sit
 * in a dock along the bottom, like the studio's. Both are drawn and CSS picks
 * one, so the server render already matches the screen.
 */
export function PageBar(props: BarProps) {
  return (
    <>
      <PageCorners {...props} className="sm:hidden" />
      <PageDock {...props} className="hidden sm:flex" />
    </>
  );
}

/** The round corner buttons: the page's own background, so they read over any photo. */
const CORNER_BUTTON =
  "pressable pointer-events-auto flex size-11 items-center justify-center rounded-full bg-background/90 text-foreground shadow-border backdrop-blur-sm hover:shadow-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

/**
 * Phones: the mark top-left and Share top-right, fixed while the page
 * scrolls. In the studio's preview it sticks to the top of the preview
 * instead and does nothing (the preview is inert).
 */
export function PageCorners({
  title,
  onShare,
  preview = false,
  className,
}: BarProps & { preview?: boolean; className?: string }) {
  const [share, setShare] = useShare(title, onShare);
  return (
    <div
      className={cn(
        "pointer-events-none z-30",
        preview ? "sticky top-0 h-0" : "fixed inset-x-0 top-0",
        className,
      )}
    >
      <div
        className={cn(
          "mx-auto flex w-full max-w-md items-start justify-between px-4",
          preview ? "pt-3" : "pt-[max(0.75rem,env(safe-area-inset-top))]",
        )}
      >
        <Link
          to="/"
          aria-label="Made with Identicuz"
          title="Made with Identicuz"
          className={CORNER_BUTTON}
        >
          <MiniMark className="size-4" />
        </Link>
        <button
          type="button"
          aria-label="Share this page"
          title="Share this page"
          className={CORNER_BUTTON}
          onClick={() => void share.start("sheet")}
        >
          <Share className="size-4" aria-hidden />
        </button>
      </div>
      <ShareSheet title={title} share={share} onOpenChange={setShare} />
    </div>
  );
}

/**
 * Wider screens: the studio's dock, in the page's theme, along the bottom.
 * The icon nearest the pointer rises, as in the studio. In the preview it
 * sticks to the bottom of the preview.
 */
export function PageDock({
  title,
  onShare,
  preview = false,
  className,
}: BarProps & { preview?: boolean; className?: string }) {
  return (
    <StudioMotion>
      <PageDockInner title={title} onShare={onShare} preview={preview} className={className} />
    </StudioMotion>
  );
}

function PageDockInner({
  title,
  onShare,
  preview,
  className,
}: BarProps & { preview: boolean; className?: string }) {
  const mouseX = useMotionValue(Infinity);
  const reduced = useReducedMotion();
  const magnify =
    useMedia("(hover: hover) and (pointer: fine) and (min-width: 640px)") && !reduced && !preview;
  const [share, setShare] = useShare(title, onShare);
  const open = share.menu === "popover";
  return (
    <div className={cn("studio-dock-wrap page-dock", preview && "page-dock-preview", className)}>
      <nav
        aria-label="This page"
        className="studio-dock"
        onMouseMove={(event) => {
          if (magnify && !open) mouseX.set(event.clientX);
        }}
        onMouseLeave={() => mouseX.set(Infinity)}
      >
        <Link to="/" title="Made with Identicuz" className={dockItemClass(false)}>
          <DockFace mouseX={mouseX} Icon={MiniMark} label="Identicuz" />
        </Link>
        <span aria-hidden className="studio-dock-divider" />
        <Popover
          open={open}
          // Opening goes through start() (the system sheet may come first); closing as usual.
          onOpenChange={(next) => {
            if (!next) setShare(false);
          }}
          trigger={
            <DockItem
              mouseX={mouseX}
              Icon={Share}
              label="Share"
              active={false}
              aria-label="Share this page"
              className={open ? "text-foreground" : undefined}
              onClick={() => {
                mouseX.set(Infinity);
                void share.start("popover");
              }}
            />
          }
          side="top"
          align="center"
          aria-label="Share this page"
          className="bg-transparent p-0 shadow-none"
        >
          <ShareMenu title={title} url={share.url} onShare={share.count} />
        </Popover>
      </nav>
    </div>
  );
}

type ShareState = {
  /** Which menu is open, if any. */
  menu: "sheet" | "popover" | null;
  url: string;
  count: (channel: ShareChannel) => void;
  /** Share: the system sheet on phones and tablets, else this menu. */
  start: (menu: "sheet" | "popover") => Promise<void>;
};

/** Share's state: the address, the open menu, and counting each share. */
function useShare(
  title: string,
  onShare?: (channel: ShareChannel) => void,
): [ShareState, (open: boolean) => void] {
  const [menu, setMenu] = useState<ShareState["menu"]>(null);
  const [url, setUrl] = useState("");
  const count = (channel: ShareChannel) => onShare?.(channel);

  async function start(next: "sheet" | "popover") {
    // A second press closes the menu.
    if (menu) {
      setMenu(null);
      return;
    }
    const address = sharedPageUrl();
    setUrl(address);
    if (prefersSystemShare()) {
      try {
        if (await systemShare(title, address)) count("native");
        return;
      } catch {
        // The sheet was refused (an old browser): fall back to the menu.
      }
    }
    setMenu(next);
  }

  return [{ menu, url, count, start }, (open) => setMenu(open ? menu : null)];
}

/** The share menu as a bottom sheet (phones without a system share sheet). */
function ShareSheet({
  title,
  share,
  onOpenChange,
}: {
  title: string;
  share: ShareState;
  onOpenChange: (open: boolean) => void;
}) {
  const theme = usePageTheme();
  return (
    <Drawer open={share.menu === "sheet"} onOpenChange={onOpenChange}>
      <DrawerContent
        className="page-theme bg-background"
        style={theme.vars as CSSProperties}
        aria-describedby={undefined}
      >
        <DrawerTitle className="sr-only">Share this page</DrawerTitle>
        <SheetBody>
          <ShareMenu title={title} url={share.url} onShare={share.count} framed={false} />
        </SheetBody>
      </DrawerContent>
    </Drawer>
  );
}

function SheetBody({ children }: { children: ReactNode }) {
  return <div className="px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1">{children}</div>;
}
