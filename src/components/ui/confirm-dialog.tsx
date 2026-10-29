import type { ReactNode } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ConfirmAction = {
  label: string;
  onClick: () => void;
  /** The safest choice is "outline"; the one most people want, "default". */
  variant?: "default" | "outline" | "ghost";
  /** A choice that throws work away. */
  destructive?: boolean;
  disabled?: boolean;
};

/**
 * A question that needs an answer before going on (unsaved changes, delete).
 * Radix AlertDialog: focus is trapped, Esc and the cancel button close it,
 * and clicking outside does not (so nothing is decided by accident).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  actions,
  cancelLabel = "Keep editing",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  /** In reading order; the last one is the main choice. */
  actions: ConfirmAction[];
  cancelLabel?: string;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="confirm-overlay fixed inset-0 z-50 bg-foreground/25" />
        <AlertDialog.Content className="confirm-dialog fixed left-1/2 top-1/2 z-50 flex w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-border-hover outline-none">
          <div className="flex flex-col gap-1.5">
            <AlertDialog.Title className="font-display text-2xl leading-tight tracking-display text-foreground">
              {title}
            </AlertDialog.Title>
            <AlertDialog.Description className="text-sm text-muted-foreground">
              {description}
            </AlertDialog.Description>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <AlertDialog.Cancel asChild>
              <Button type="button" variant="ghost">
                {cancelLabel}
              </Button>
            </AlertDialog.Cancel>
            {actions.map((action) => (
              <Button
                key={action.label}
                type="button"
                variant={action.variant ?? "outline"}
                disabled={action.disabled}
                className={cn(
                  action.destructive &&
                    (action.variant === "default"
                      ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      : "text-destructive"),
                )}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
