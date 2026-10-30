import { useCallback, useEffect, useRef, useState } from "react";
import { Tour, useTour, type TourStep } from "@/components/ui/product-tour";
import type { TourChapter } from "@/components/tours/chapters";

/**
 * One chapter of the walkthrough: opens by itself once `ready` turns true
 * (unless it was finished or skipped before), and `start` replays it.
 * Render `element` anywhere on the screen.
 */
export function useTourChapter(
  chapter: TourChapter,
  ready: boolean,
  options: { container?: HTMLElement | null } = {},
) {
  const tour = useTour(chapter.storageKey);
  const { start: openTour, seen, markSeen } = tour;
  const [steps, setSteps] = useState<readonly TourStep[]>(chapter.steps);
  // Storage can be blocked: still only once per visit.
  const shown = useRef(false);

  const start = useCallback(() => {
    const onScreen = chapter.steps.filter(
      (step) => !step.target || document.querySelector(step.target),
    );
    if (onScreen.length === 0) return;
    shown.current = true;
    setSteps(onScreen);
    openTour();
  }, [chapter, openTour]);

  useEffect(() => {
    if (!ready || shown.current || seen()) return;
    const timer = window.setTimeout(start, chapter.delay);
    return () => window.clearTimeout(timer);
  }, [ready, seen, start, chapter.delay]);

  const element = (
    <Tour
      steps={steps}
      open={tour.open}
      onOpenChange={tour.setOpen}
      index={tour.index}
      onIndexChange={tour.setIndex}
      onFinish={markSeen}
      onSkip={markSeen}
      finishLabel={chapter.finishLabel}
      container={options.container}
    />
  );

  return { start, open: tour.open, element };
}
