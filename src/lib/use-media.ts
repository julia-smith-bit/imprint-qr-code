import { useCallback, useSyncExternalStore } from "react";

/** Whether a media query matches, kept up to date. False while rendering on the server. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Phones and touch screens get a bottom sheet; mouse screens, a popover. */
export const SHEET_MEDIA = "(max-width: 639px), (pointer: coarse)";
