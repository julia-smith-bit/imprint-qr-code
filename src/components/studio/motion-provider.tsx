import type { ReactNode } from "react";
import { LazyMotion, MotionConfig, domAnimation } from "motion/react";

/**
 * Motion for the studio only (the dock, its Actions popover, folding). The
 * lighter feature set, and the device's reduced-motion setting is honored:
 * movement becomes instant, fades stay.
 */
export function StudioMotion({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}
