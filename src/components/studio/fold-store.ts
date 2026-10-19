import { useSyncExternalStore } from "react";

/*
 * Open / folded state for the studio's sections and cards. Kept outside React
 * so it survives switching tabs (each tab's fields unmount). Sections are
 * remembered per browser; cards only for this visit, by their row key.
 */
const STORAGE_KEY = "imprint-folds";
const states = new Map<string, boolean>();
const listeners = new Set<() => void>();
let loaded = false;

function loadStored() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as unknown;
    if (stored && typeof stored === "object") {
      for (const [id, open] of Object.entries(stored)) {
        if (typeof open === "boolean" && !states.has(id)) states.set(id, open);
      }
    }
  } catch {
    // storage blocked or unreadable: every section starts open
  }
}

function saveStored() {
  try {
    const sections = Object.fromEntries([...states].filter(([id]) => id.startsWith("section:")));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sections));
  } catch {
    // storage blocked: folds just aren't remembered next time
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sets several folds at once (Collapse all, or a page opened from My creations). */
export function setFolds(ids: readonly string[], open: boolean) {
  loadStored();
  for (const id of ids) states.set(id, open);
  if (ids.some((id) => id.startsWith("section:"))) saveStored();
  for (const listener of listeners) listener();
}

export function cardFoldId(key: string): string {
  return `card:${key}`;
}

export function useFold(id: string, fallback = true): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    subscribe,
    () => {
      loadStored();
      return states.get(id) ?? fallback;
    },
    () => fallback,
  );
  return [open, (next: boolean) => setFolds([id], next)];
}

/** Whether every card in a list is folded, for its Collapse all / Expand all button. */
export function useAllFolded(keys: readonly string[]): boolean {
  return useSyncExternalStore(
    subscribe,
    () => keys.length > 0 && keys.every((key) => states.get(cardFoldId(key)) === false),
    () => false,
  );
}
