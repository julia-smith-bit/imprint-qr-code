import { useId, useRef, useState, type ReactNode } from "react";
import { m } from "motion/react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { cardFoldId, setFolds, useAllFolded, useFold } from "@/components/studio/fold-store";
import { cn } from "@/lib/utils";

/**
 * The folding part: animates its height, and while folded (or folding) clips
 * and turns `inert`, so nothing inside can be focused or read out. Content
 * stays mounted, so typed values and image previews survive.
 */
export function FoldRegion({
  id,
  open,
  labelledBy,
  children,
  className,
}: {
  id: string;
  open: boolean;
  labelledBy?: string;
  children: ReactNode;
  className?: string;
}) {
  const [moving, setMoving] = useState(false);
  return (
    <m.div
      id={id}
      role={labelledBy ? "region" : undefined}
      aria-labelledby={labelledBy}
      initial={false}
      animate={open ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
      transition={{ height: { type: "spring", bounce: 0, duration: 0.35 }, opacity: { duration: 0.2 } }}
      onAnimationStart={() => setMoving(true)}
      onAnimationComplete={() => setMoving(false)}
      // Clip only while moving or folded, so focus rings inside aren't cut off.
      style={{ overflow: open && !moving ? "visible" : "hidden" }}
      inert={!open}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** A problem a folded section or card must still show: an icon and words, never color alone. */
export function FoldProblem({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <span id={id} className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
      <CircleAlert className="size-3.5 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

/**
 * A studio section that folds to one line: its title and, while folded, a
 * summary of what's inside (and any problem in it). The disclosure pattern:
 * a heading holding a button that says whether it's expanded.
 */
export function FoldSection({
  id,
  title,
  summary,
  problem,
  hint,
  children,
  className,
}: {
  /** Remembered per browser: "links:items", "style:font"… */
  id: string;
  title: ReactNode;
  summary?: ReactNode;
  problem?: string | null;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useFold(`section:${id}`);
  const headingId = useId();
  const regionId = useId();
  const summaryId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const regionRef = useRef<HTMLDivElement>(null);

  function toggle() {
    // Folding away the field that has focus: focus stays on the header instead.
    if (open && regionRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    setOpen(!open);
  }

  return (
    <section className={cn("flex flex-col border-t border-border pt-2", className)}>
      <h2 id={headingId} className="text-sm font-medium text-foreground">
        <button
          ref={buttonRef}
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={regionId}
          aria-describedby={open ? undefined : summaryId}
          className="group flex min-h-12 w-full items-center justify-between gap-3 rounded-md py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span>{title}</span>
            {!open && (summary || problem) ? (
              <span
                id={summaryId}
                className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 [contain:inline-size]"
              >
                {summary ? (
                  <span className="text-xs font-normal text-muted-foreground">{summary}</span>
                ) : null}
                {problem ? <FoldProblem>{problem}</FoldProblem> : null}
              </span>
            ) : null}
          </span>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground duration-quick ease-out group-hover:bg-well group-hover:text-foreground">
            <ChevronDown
              className={cn(
                "size-4 transition-transform duration-fast ease-out motion-reduce:transition-none",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </span>
        </button>
      </h2>
      <div ref={regionRef}>
        <FoldRegion id={regionId} open={open} labelledBy={headingId}>
          <div className="flex flex-col gap-3 pb-4 pt-2">
            {children}
            {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
          </div>
        </FoldRegion>
      </div>
    </section>
  );
}

/**
 * The name of a card that folds (a link, a profile): a button that folds and
 * unfolds it. Folded, it also shows what the card holds and any problem.
 */
export function CardFoldButton({
  open,
  onToggle,
  controls,
  name,
  summary,
  problem,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  controls: string;
  name: ReactNode;
  summary: string;
  problem: string | null;
  className?: string;
}) {
  const summaryId = useId();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      aria-describedby={open ? undefined : summaryId}
      className={cn(
        "group flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <ChevronDown
        className={cn(
          "size-4 shrink-0 text-muted-foreground transition-transform duration-fast ease-out group-hover:text-foreground motion-reduce:transition-none",
          !open && "-rotate-90",
        )}
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground group-hover:text-foreground">
          {name}
        </span>
        {!open ? (
          // Sized by the card, never by its own text: a long label can't widen the page.
          <span
            id={summaryId}
            className="flex w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 [contain:inline-size]"
          >
            <span className="min-w-0 truncate text-sm text-foreground">{summary}</span>
            {problem ? <FoldProblem>{problem}</FoldProblem> : null}
          </span>
        ) : null}
      </span>
    </button>
  );
}

/** A card's fold, for lists that render cards inline (hooks can't run inside their map). */
export function CardFold({
  id,
  children,
}: {
  /** The row's key. */
  id: string;
  children: (fold: { open: boolean; toggle: () => void; regionId: string }) => ReactNode;
}) {
  const [open, setOpen] = useFold(cardFoldId(id));
  const regionId = useId();
  return <>{children({ open, toggle: () => setOpen(!open), regionId })}</>;
}

/** "Collapse all" / "Expand all" for a list of cards. */
export function FoldAllButton({ keys, noun }: { keys: readonly string[]; noun: string }) {
  const allFolded = useAllFolded(keys);
  if (keys.length < 2) return null;
  return (
    <button
      type="button"
      onClick={() => setFolds(keys.map(cardFoldId), allFolded)}
      className="inline-flex min-h-9 items-center gap-1 self-end rounded-md px-1 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ChevronDown
        className={cn(
          "size-3.5 transition-transform duration-fast motion-reduce:transition-none",
          !allFolded && "rotate-180",
        )}
        aria-hidden
      />
      {allFolded ? `Expand all ${noun}` : `Collapse all ${noun}`}
    </button>
  );
}
