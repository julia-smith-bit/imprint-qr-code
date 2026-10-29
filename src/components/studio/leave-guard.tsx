import { useRef, useState, type RefObject } from "react";
import { useBlocker } from "@tanstack/react-router";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

/**
 * Leaving the studio with unsaved edits asks first: Save & leave, Discard,
 * or Keep editing. Closing or reloading the tab gets the browser's own
 * prompt (browsers don't allow a custom one); the edits are kept on this
 * device either way. `bypass` lets the studio navigate on its own terms
 * (after starting a new page, or to unlock when signed out).
 */
export function LeaveGuard({
  dirty,
  bypass,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  bypass: RefObject<boolean>;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
}) {
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const [saving, setSaving] = useState(false);
  const blocker = useBlocker({
    shouldBlockFn: () => dirtyRef.current && !bypass.current,
    enableBeforeUnload: () => dirtyRef.current && !bypass.current,
    withResolver: true,
  });
  const blocked = blocker.status === "blocked";

  return (
    <ConfirmDialog
      open={blocked}
      onOpenChange={(open) => {
        if (!open && !saving) blocker.reset?.();
      }}
      title="Save your changes?"
      description="This page has edits that aren't saved yet, so your live page doesn't show them."
      actions={[
        {
          label: "Discard",
          destructive: true,
          disabled: saving,
          onClick: () => {
            onDiscard();
            blocker.proceed?.();
          },
        },
        {
          label: saving ? "Saving…" : "Save & leave",
          variant: "default",
          disabled: saving,
          onClick: () => {
            setSaving(true);
            void onSave().then((saved) => {
              setSaving(false);
              if (saved) blocker.proceed?.();
              else blocker.reset?.();
            });
          },
        },
      ]}
    />
  );
}
