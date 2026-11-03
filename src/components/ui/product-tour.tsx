import * as React from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useReducedMotion,
} from "motion/react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * A spotlight walkthrough: dims the page, cuts a hole around one real element
 * at a time and puts a card beside it. Ported from 21st.dev's product-tour
 * (laziekiki, MIT): `motion/react` with `m.*` because the studio runs
 * LazyMotion strict, the Identicuz tokens instead of zinc, no dark theme.
 * Brings its own (light) motion features, so it works outside the studio too.
 * Keyboard: Esc skips, ← / → step, Tab stays inside the card.
 */

export type TourPlacement = "top" | "bottom" | "left" | "right" | "auto" | "center";

export type TourStep = {
  /** A CSS selector. Missing or not found: the card sits in the middle. */
  target?: string;
  title: string;
  content: React.ReactNode;
  placement?: TourPlacement;
  padding?: number;
};

export type TourProps = {
  steps: readonly TourStep[];
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  index?: number;
  onIndexChange?: (index: number) => void;
  onFinish?: () => void;
  onSkip?: () => void;
  /** Dots instead of "2 of 4". */
  showProgress?: boolean;
  clickToNext?: boolean;
  /** The last step's button. */
  finishLabel?: string;
  /**
   * Render inside this element instead of over the whole screen: a modal
   * sheet (the analytics drawer) traps focus and clicks within itself.
   */
  container?: HTMLElement | null;
  className?: string;
};

type Rect = { top: number; left: number; width: number; height: number };
type Side = "top" | "bottom" | "left" | "right";

const SPRING = { type: "spring" as const, stiffness: 320, damping: 32, mass: 0.7 };
const GAP = 14;
const EDGE = 12;
const SCRIM = "color-mix(in oklab, var(--color-foreground) 55%, transparent)";

export function Tour({
  steps,
  open,
  onOpenChange,
  index: controlledIndex,
  onIndexChange,
  onFinish,
  onSkip,
  showProgress = false,
  clickToNext = false,
  finishLabel = "Done",
  container = null,
  className,
}: TourProps) {
  const reduce = useReducedMotion();
  const titleId = React.useId();
  const bodyId = React.useId();
  const [mounted, setMounted] = React.useState(false);
  const [indexState, setIndexState] = React.useState(0);
  const index = controlledIndex ?? indexState;
  const setIndex = React.useCallback(
    (i: number) => {
      onIndexChange?.(i);
      setIndexState(i);
    },
    [onIndexChange],
  );

  const cardRef = React.useRef<HTMLDivElement>(null);
  const returnFocus = React.useRef<HTMLElement | null>(null);
  const [rect, setRect] = React.useState<Rect | null>(null);
  const [cardSize, setCardSize] = React.useState({ w: 320, h: 180 });
  const [vp, setVp] = React.useState({ w: 1024, h: 768 });

  React.useEffect(() => setMounted(true), []);

  const step = open ? steps[index] : undefined;
  const count = steps.length;
  const isFirst = index === 0;
  const isLast = index === count - 1;
  const pad = step?.padding ?? 8;

  const close = React.useCallback(() => {
    onOpenChange?.(false);
    setIndexState(0);
  }, [onOpenChange]);

  const finish = React.useCallback(() => {
    onFinish?.();
    close();
  }, [onFinish, close]);

  const skip = React.useCallback(() => {
    onSkip?.();
    close();
  }, [onSkip, close]);

  const next = React.useCallback(() => {
    if (isLast) finish();
    else setIndex(index + 1);
  }, [isLast, finish, index, setIndex]);

  const back = React.useCallback(() => {
    if (!isFirst) setIndex(index - 1);
  }, [isFirst, index, setIndex]);

  // Focus goes back to whatever opened the tour (the "How it works" button).
  React.useEffect(() => {
    if (!open) return;
    returnFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => returnFocus.current?.focus({ preventScroll: true });
  }, [open]);

  React.useEffect(() => {
    if (!step) return;
    const find = () =>
      step.target ? (document.querySelector(step.target) as HTMLElement | null) : null;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Positions are relative to the container (or the screen).
        const box = container?.getBoundingClientRect() ?? {
          top: 0,
          left: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        };
        setVp({ w: box.width, h: box.height });
        const r = find()?.getBoundingClientRect();
        setRect(
          r && r.width > 0
            ? { top: r.top - box.top, left: r.left - box.left, width: r.width, height: r.height }
            : null,
        );
      });
    };

    const el = find();
    el?.scrollIntoView({
      behavior: reduce ? "auto" : "smooth",
      block: "center",
      inline: "nearest",
    });
    measure();
    const settle = window.setTimeout(measure, reduce ? 0 : 360);
    const resize = new ResizeObserver(measure);
    if (el) resize.observe(el);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      resize.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [step, reduce, container]);

  React.useLayoutEffect(() => {
    if (!cardRef.current) return;
    const { offsetWidth: w, offsetHeight: h } = cardRef.current;
    setCardSize((size) => (size.w === w && size.h === h ? size : { w, h }));
  }, [index, open, rect, vp.w]);

  React.useEffect(() => {
    if (!open) return;
    // Capture on window: runs before a sheet's or panel's own Escape (which
    // would close what the tour is pointing at).
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        skip();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        back();
      } else if (e.key === "Tab") {
        const focusables = cardRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])");
        if (!focusables?.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const inside = cardRef.current?.contains(document.activeElement);
        if (!inside || (e.shiftKey && document.activeElement === first)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, next, back, skip]);

  React.useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      cardRef.current
        ?.querySelector<HTMLElement>("[data-tour-primary]")
        ?.focus({ preventScroll: true });
    }, 40);
    return () => window.clearTimeout(t);
  }, [open, index]);

  if (!mounted) return null;

  const { left, top } = step ? placeCard(step, rect, cardSize, vp, pad) : { left: 0, top: 0 };
  const spot = rect
    ? {
        top: rect.top - pad,
        left: rect.left - pad,
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }
    : null;

  return createPortal(
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <AnimatePresence>
          {step ? (
            <m.div
              key="tour-layer"
              // A sheet's drag would otherwise start on the blocking layer.
              data-vaul-no-drag=""
              className={cn(
                container ? "absolute inset-0 z-[100]" : "fixed inset-0 z-[100]",
                className,
              )}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.2 }}
            >
              {/* Blocks the page while the tour is open. */}
              <div className="absolute inset-0" onClick={() => clickToNext && next()} />

              {spot ? (
                <m.div
                  aria-hidden
                  className="pointer-events-none absolute rounded-lg"
                  initial={false}
                  animate={spot}
                  transition={reduce ? { duration: 0 } : SPRING}
                  style={{
                    boxShadow: `0 0 0 9999px ${SCRIM}, 0 0 0 2px var(--color-card), 0 8px 40px rgb(0 0 0 / 0.18)`,
                  }}
                />
              ) : (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{ background: SCRIM }}
                />
              )}

              <m.div
                ref={cardRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={bodyId}
                className="absolute w-[20rem] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-card p-4 text-card-foreground shadow-border-hover sm:p-5"
                initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1, left, top }}
                transition={reduce ? { duration: 0 } : SPRING}
                style={{ left, top }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <h2
                    id={titleId}
                    className="font-display text-2xl leading-tight tracking-display text-foreground"
                  >
                    {step.title}
                  </h2>
                  <button
                    type="button"
                    onClick={skip}
                    aria-label="Close tour"
                    className="pressable -mr-1.5 -mt-1 rounded-md p-1.5 text-muted-foreground transition-colors duration-quick ease-out hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </div>

                <div id={bodyId} className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {step.content}
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  {showProgress ? (
                    <div
                      className="flex items-center gap-1.5"
                      aria-label={`Step ${index + 1} of ${count}`}
                    >
                      {steps.map((_, i) => (
                        <span
                          key={i}
                          aria-hidden
                          className={cn(
                            "h-1.5 rounded-full transition-all duration-fast ease-out",
                            i === index ? "w-4 bg-foreground" : "w-1.5 bg-border",
                          )}
                        />
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {index + 1} of {count}
                    </span>
                  )}

                  <div className="flex items-center gap-1">
                    {!isFirst ? (
                      <Button type="button" variant="ghost" size="sm" onClick={back}>
                        <ArrowLeft aria-hidden />
                        Back
                      </Button>
                    ) : null}
                    <Button type="button" size="sm" data-tour-primary onClick={next}>
                      {isLast ? finishLabel : "Next"}
                      {!isLast ? <ArrowRight aria-hidden /> : null}
                    </Button>
                  </div>
                </div>
              </m.div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </MotionConfig>
    </LazyMotion>,
    container ?? document.body,
  );
}

/**
 * Where the card goes: the step's side if it fits, else the first side that
 * does. A target too big for any side (a tall preview on a phone) keeps the
 * card on the screen edge farther from the target's middle.
 */
function placeCard(
  step: TourStep,
  rect: Rect | null,
  card: { w: number; h: number },
  vp: { w: number; h: number },
  pad: number,
): { left: number; top: number } {
  const clampLeft = (x: number) => Math.min(Math.max(EDGE, x), vp.w - EDGE - card.w);
  const clampTop = (y: number) => Math.min(Math.max(EDGE, y), vp.h - EDGE - card.h);
  if (!rect || step.placement === "center") {
    return { left: clampLeft(vp.w / 2 - card.w / 2), top: clampTop(vp.h / 2 - card.h / 2) };
  }

  const space = GAP + pad;
  const fits: Record<Side, boolean> = {
    bottom: rect.top + rect.height + space + card.h <= vp.h - EDGE,
    top: rect.top - space - card.h >= EDGE,
    right: rect.left + rect.width + space + card.w <= vp.w - EDGE,
    left: rect.left - space - card.w >= EDGE,
  };
  const wanted = step.placement && step.placement !== "auto" ? [step.placement] : [];
  const side = ([...wanted, "bottom", "top", "right", "left"] as Side[]).find((s) => fits[s]);

  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  switch (side) {
    case "bottom":
      return { left: clampLeft(cx - card.w / 2), top: rect.top + rect.height + space };
    case "top":
      return { left: clampLeft(cx - card.w / 2), top: rect.top - space - card.h };
    case "right":
      return { left: rect.left + rect.width + space, top: clampTop(cy - card.h / 2) };
    case "left":
      return { left: rect.left - space - card.w, top: clampTop(cy - card.h / 2) };
    default:
      return {
        left: clampLeft(cx - card.w / 2),
        top: cy < vp.h / 2 ? vp.h - EDGE - card.h : EDGE,
      };
  }
}

/** Open state for a Tour, plus a "seen" flag kept in localStorage under `storageKey`. */
export function useTour(storageKey?: string) {
  const [open, setOpen] = React.useState(false);
  const [index, setIndex] = React.useState(0);

  const seen = React.useCallback(() => {
    if (!storageKey) return false;
    try {
      return localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  }, [storageKey]);

  const start = React.useCallback(() => {
    setIndex(0);
    setOpen(true);
  }, []);

  const markSeen = React.useCallback(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, "1");
    } catch {
      // storage blocked: the tour may show again next visit
    }
  }, [storageKey]);

  return { open, setOpen, index, setIndex, start, seen, markSeen };
}
