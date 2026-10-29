import type { ComponentProps, ReactNode, RefObject } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { AnimatePresence, m } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * A popover that springs open from its trigger (the Animate UI pattern):
 * Radix handles focus, Esc, outside clicks and collisions; motion animates it
 * in and out. Must be used inside a LazyMotion provider (StudioMotion).
 */
export function Popover({
  open,
  onOpenChange,
  trigger,
  anchor,
  children,
  className,
  side = "top",
  align = "center",
  sideOffset = 12,
  ...content
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  /** Positions against this element instead of the trigger (a trigger that changes size would drag the popover along). */
  anchor?: RefObject<HTMLElement | null>;
  children: ReactNode;
  className?: string;
} & Pick<
  ComponentProps<typeof PopoverPrimitive.Content>,
  | "side"
  | "align"
  | "sideOffset"
  | "aria-label"
  | "aria-labelledby"
  | "onOpenAutoFocus"
  | "onCloseAutoFocus"
>) {
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {anchor ? <PopoverPrimitive.Anchor virtualRef={anchor as RefObject<HTMLElement>} /> : null}
      <PopoverPrimitive.Trigger asChild>{trigger}</PopoverPrimitive.Trigger>
      <AnimatePresence>
        {open ? (
          <PopoverPrimitive.Portal forceMount>
            <PopoverPrimitive.Content
              forceMount
              asChild
              side={side}
              align={align}
              sideOffset={sideOffset}
              collisionPadding={16}
              {...content}
            >
              <m.div
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                style={{ transformOrigin: "var(--radix-popover-content-transform-origin)" }}
                className={cn(
                  "z-50 w-[min(20rem,calc(100vw-2rem))] rounded-2xl bg-card p-2 text-card-foreground shadow-border-hover outline-none",
                  className,
                )}
              >
                {children}
              </m.div>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        ) : null}
      </AnimatePresence>
    </PopoverPrimitive.Root>
  );
}
