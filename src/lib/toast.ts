import type { ReactNode } from "react";
import { Toast } from "@base-ui/react/toast";

/**
 * Toasts tell people how something they just did turned out (saved, deleted,
 * downloaded, failed). Field problems and anything that must stay visible
 * belong inline instead: a toast goes away.
 *
 * One manager for the whole app, so plain functions can raise toasts too.
 * <Toaster /> (components/ui/toast.tsx) renders them.
 */
export const toastManager = Toast.createToastManager();

export type ToastType = "success" | "error" | "warning" | "info" | "loading";

export type NotifyOptions = {
  description?: ReactNode;
  /** A single button on the toast (Undo, Retry, Reload…). */
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it goes; 0 keeps it until closed. */
  timeout?: number;
  /** Reusing an id updates that toast in place. */
  id?: string;
  onClose?: () => void;
};

/** Long enough to read; errors stay longest. */
export const TOAST_TIMEOUTS: Record<Exclude<ToastType, "loading">, number> = {
  success: 4000,
  info: 5000,
  warning: 6000,
  error: 8000,
};

function settings(type: ToastType, title: ReactNode, options: NotifyOptions = {}) {
  const { action } = options;
  return {
    type,
    title,
    description: options.description,
    timeout: type === "loading" ? 0 : (options.timeout ?? TOAST_TIMEOUTS[type]),
    // Problems are announced at once; the rest waits its turn.
    priority: type === "error" || type === "warning" ? ("high" as const) : ("low" as const),
    actionProps: action
      ? {
          children: action.label,
          onClick: () => {
            action.onClick();
          },
        }
      : undefined,
    onClose: options.onClose,
  };
}

function add(type: ToastType, title: ReactNode, options: NotifyOptions = {}): string {
  return toastManager.add({ id: options.id, ...settings(type, title, options) });
}

/** The message a failed request carries, or a fallback. */
export function errorMessage(error: unknown, fallback = "Something went wrong. Try again."): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

type Outcome = { title: ReactNode } & NotifyOptions;

export const notify = {
  success: (title: ReactNode, options?: NotifyOptions) => add("success", title, options),
  error: (title: ReactNode, options?: NotifyOptions) => add("error", title, options),
  warning: (title: ReactNode, options?: NotifyOptions) => add("warning", title, options),
  info: (title: ReactNode, options?: NotifyOptions) => add("info", title, options),
  loading: (title: ReactNode, options?: NotifyOptions) => add("loading", title, options),

  /** Change a toast in place (the loading → done swap animates). */
  update(id: string, type: ToastType, title: ReactNode, options?: NotifyOptions) {
    toastManager.update(id, settings(type, title, options));
  },

  close(id?: string) {
    toastManager.close(id);
  },

  /**
   * One toast that follows a request: a spinner while it runs, then a check
   * or a cross. Returns the request's own promise.
   */
  promise<T>(
    promise: Promise<T>,
    messages: {
      loading: ReactNode;
      success: Outcome | ((value: T) => Outcome);
      error: Outcome | ((error: unknown) => Outcome);
    },
    /** Reuse one toast for repeated runs (each save replaces the last). */
    options: { id?: string } = {},
  ): Promise<T> {
    const id = add("loading", messages.loading, { id: options.id });
    promise.then(
      (value) => {
        const { title, ...options } =
          typeof messages.success === "function" ? messages.success(value) : messages.success;
        notify.update(id, "success", title, options);
      },
      (error: unknown) => {
        const { title, ...options } =
          typeof messages.error === "function" ? messages.error(error) : messages.error;
        notify.update(id, "error", title, options);
      },
    );
    return promise;
  },
};
