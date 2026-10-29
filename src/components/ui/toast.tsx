import { useSyncExternalStore } from "react";
import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";
import { toastManager, type ToastType } from "@/lib/toast";
import { cn } from "@/lib/utils";

/**
 * The app's toasts: Base UI does the stack, timers, swipe and screen-reader
 * announcements; styles.css (.toast*) animates them the Animate UI way —
 * they rise with a blur, stack with a peek and fan out on hover, the icon
 * draws itself, and a bar shows the time left.
 *
 * Phones and tablets: top centre, clear of the studio dock. Desktops: bottom right.
 */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager} limit={3}>
      <Toast.Portal>
        <Toast.Viewport className="toast-viewport">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

const WIDE = "(min-width: 1024px)";

function subscribeWide(listener: () => void) {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  const wide = useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      swipeDirection={wide ? ["right", "down"] : ["up"]}
      className="toast"
    >
      <Toast.Content className="toast-content">
        <ToastIcon key={toast.type} type={toast.type as ToastType | undefined} />
        <div key={toast.updateKey} className="toast-text">
          <Toast.Title className="text-sm font-medium text-foreground" />
          <Toast.Description className="text-sm text-muted-foreground empty:hidden" />
        </div>
        {toast.actionProps ? (
          <Toast.Action
            className={cn(
              "pressable h-8 shrink-0 self-center rounded-md border border-border bg-card px-2.5 text-sm font-medium text-foreground",
              "hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            )}
          />
        ) : null}
        <Toast.Close
          aria-label="Dismiss"
          className="toast-close focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden className="size-4" />
        </Toast.Close>
      </Toast.Content>
      {toast.type !== "loading" && (toast.timeout ?? 5000) > 0 ? (
        <div className="toast-progress" aria-hidden>
          <div
            key={toast.updateKey}
            className="toast-progress-bar"
            style={{ animationDuration: `${toast.timeout ?? 5000}ms` }}
          />
        </div>
      ) : null}
    </Toast.Root>
  ));
}

/** Drawn, not swapped: the check and cross trace themselves in (styles.css). */
function ToastIcon({ type }: { type: ToastType | undefined }) {
  if (!type) return null;
  return (
    <span className="toast-icon" data-type={type} aria-hidden>
      {type === "loading" ? (
        <svg viewBox="0 0 24 24" className="toast-spinner">
          <circle cx="12" cy="12" r="9" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" className="toast-icon-disc" />
          {type === "success" ? <path d="M7.5 12.5l3 3 6-6.5" className="toast-draw" /> : null}
          {type === "error" ? <path d="M9 9l6 6M15 9l-6 6" className="toast-draw" /> : null}
          {type === "warning" ? (
            <>
              <path d="M12 7v6" className="toast-draw" />
              <circle cx="12" cy="16.5" r="1" className="toast-dot" />
            </>
          ) : null}
          {type === "info" ? (
            <>
              <circle cx="12" cy="7.75" r="1" className="toast-dot" />
              <path d="M12 11v6" className="toast-draw" />
            </>
          ) : null}
        </svg>
      )}
    </span>
  );
}
