import { formatDistanceToNow } from "date-fns";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Edits kept on this device from an earlier visit, offered back. */
export function RestoreBanner({
  savedAt,
  changedSince,
  onRestore,
  onDismiss,
}: {
  savedAt: number;
  /** The page was saved elsewhere after these edits began. */
  changedSince: boolean;
  onRestore: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      className="flex flex-col gap-3 rounded-lg bg-card px-4 py-3 text-sm shadow-border sm:flex-row sm:items-center"
      role="status"
    >
      <History className="hidden size-5 shrink-0 text-muted-foreground sm:block" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-medium text-foreground">
          Unsaved changes from {formatDistanceToNow(savedAt, { addSuffix: true })}
        </p>
        <p className="text-muted-foreground">
          {changedSince
            ? "The page was saved somewhere else since. If you restore these, saving asks before replacing that version."
            : "They were kept on this device. Restore them to keep working."}
        </p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          Discard
        </Button>
        <Button type="button" size="sm" onClick={onRestore}>
          Restore
        </Button>
      </div>
    </div>
  );
}
