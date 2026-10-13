import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { StatsView, type StatsPage } from "@/components/stats/stats-view";
import { cn } from "@/lib/utils";

/** Side panel from this width; a bottom sheet below it. */
const WIDE = "(min-width: 1280px)";
const SNAP_POINTS = [0.6, 1];

function useMediaQuery(query: string): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

/**
 * Where page analytics open in My creations. The open page lives in the URL
 * (`?stats=<id>`), so Back closes it and a refresh keeps it.
 *
 * - under 1280px: a bottom sheet that opens at 60% (headline numbers and the
 *   trend) and drags up to full height; from 640px it lines up with the page
 *   column instead of spanning the screen.
 * - 1280px and up: a non-modal panel on the right, the list still usable
 *   beside it, so another page's Analytics just swaps the content.
 */
export function StatsDrawer({
  id,
  page,
  onClose,
}: {
  id: string | null;
  page: StatsPage | null;
  onClose: () => void;
}) {
  const wide = useMediaQuery(WIDE);
  // Keep the last page on screen while the sheet animates closed.
  const [shownId, setShownId] = useState(id);
  const [shownPage, setShownPage] = useState(page);
  useEffect(() => {
    if (id) {
      setShownId(id);
      setShownPage(page);
    }
  }, [id, page]);

  if (wide === null || !shownId) return null;
  return wide ? (
    <SidePanel open={Boolean(id)} id={shownId} page={shownPage} onClose={onClose} />
  ) : (
    <Sheet open={Boolean(id)} id={shownId} page={shownPage} onClose={onClose} />
  );
}

function Sheet({
  open,
  id,
  page,
  onClose,
}: {
  open: boolean;
  id: string;
  page: StatsPage | null;
  onClose: () => void;
}) {
  const [snap, setSnap] = useState<number | string | null>(SNAP_POINTS[0]!);
  useEffect(() => {
    if (open) setSnap(SNAP_POINTS[0]!);
  }, [open, id]);

  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      snapPoints={SNAP_POINTS}
      fadeFromIndex={0}
      activeSnapPoint={snap}
      setActiveSnapPoint={setSnap}
    >
      <DrawerContent className="mx-auto h-full max-h-[96dvh] w-full sm:max-w-2xl">
        <DrawerDescription className="sr-only">
          Visits, QR scans and clicks for this page.
        </DrawerDescription>
        <StatsView
          id={id}
          page={page}
          Title={DrawerTitle}
          onClose={onClose}
          scrollable={snap === 1}
        />
      </DrawerContent>
    </Drawer>
  );
}

function SidePanel({
  open,
  id,
  page,
  onClose,
}: {
  open: boolean;
  id: string;
  page: StatsPage | null;
  onClose: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [entered, setEntered] = useState(false);

  // Slide in after the first paint, so the transition runs.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(open));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // Focus moves to the panel when it opens or switches page.
  useEffect(() => {
    if (open) ref.current?.focus({ preventScroll: true });
  }, [open, id]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Portalled: an ancestor's translate (the sliding list column) would
  // otherwise become this fixed panel's containing block.
  return createPortal(
    <aside
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label="Page analytics"
      className={cn(
        "fixed inset-y-0 right-0 z-40 flex w-[560px] flex-col bg-background shadow-border-hover outline-none transition-[translate,opacity] duration-slow ease-smooth-out motion-reduce:transition-none",
        entered ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-full opacity-0",
      )}
    >
      <StatsView id={id} page={page} Title="h2" onClose={onClose} />
    </aside>,
    document.body,
  );
}
