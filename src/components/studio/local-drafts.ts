import type { CreationKind } from "@/lib/creations";

/**
 * Unsaved page edits kept on this device (IndexedDB), so a closed tab, a
 * crash or an expired session never loses them. IndexedDB rather than
 * localStorage: drafts can hold new photos as data URLs, well past its 5 MB.
 *
 * Cleared when the page is saved or the edits are discarded, on sign-out, and
 * after 30 days (a day for edits made signed out, which anyone using this
 * device signed out could be offered). Every call is best effort: private
 * windows and blocked storage just mean no backup.
 */
export type LocalDraft<D> = {
  v: 1;
  draft: D;
  /** The revision the edits started from (null: a page not saved yet). */
  baseRevision: number | null;
  savedAt: number;
};

const DB_NAME = "imprint-drafts";
const STORE = "drafts";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 30 * DAY_MS;
const SIGNED_OUT_MAX_AGE_MS = DAY_MS;
const SIGNED_OUT = "anon";

function expired(key: string, savedAt: number | undefined): boolean {
  const maxAge = key.startsWith(`${SIGNED_OUT}:`) ? SIGNED_OUT_MAX_AGE_MS : MAX_AGE_MS;
  return !savedAt || Date.now() - savedAt > maxAge;
}

let opening: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

async function run<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  const db = await database();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = action(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** One slot per account, page type and page ("new" until its first save). */
export function localDraftKey(owner: string | null, kind: CreationKind, id: string | null): string {
  return `${owner ?? SIGNED_OUT}:${kind}:${id ?? "new"}`;
}

/**
 * A page's first save: drop its "new" slot, and the one kept before the
 * account existed (the creator signed up to save it).
 */
export async function forgetNewPageDrafts(key: string): Promise<void> {
  const [, kind] = key.split(":");
  await Promise.all([deleteLocalDraft(key), deleteLocalDraft(`${SIGNED_OUT}:${kind}:new`)]);
}

export async function readLocalDraft<D>(key: string): Promise<LocalDraft<D> | null> {
  const value = (await run("readonly", (store) => store.get(key))) as LocalDraft<D> | undefined;
  if (!value || value.v !== 1 || expired(key, value.savedAt)) return null;
  return value;
}

/** A backup to offer back, and the slot it is in. */
export type OfferedDraft<D> = LocalDraft<D> & { key: string };

/**
 * The backup to offer when a page is opened: this account's own, else
 * (signed in now) one kept while signed out, e.g. before unlocking to save.
 */
export async function readOfferedDraft<D>(
  owner: string | null,
  kind: CreationKind,
  id: string | null,
): Promise<OfferedDraft<D> | null> {
  const keys = [localDraftKey(owner, kind, id)];
  if (owner !== null) keys.push(localDraftKey(null, kind, id));
  for (const key of keys) {
    const value = await readLocalDraft<D>(key);
    if (value) return { ...value, key };
  }
  return null;
}

export async function writeLocalDraft<D>(key: string, value: LocalDraft<D>): Promise<void> {
  await run("readwrite", (store) => store.put(value, key));
}

export async function deleteLocalDraft(key: string): Promise<void> {
  await run("readwrite", (store) => store.delete(key));
}

/** Sign-out: nothing of this account's stays on the device. */
export async function clearLocalDrafts(): Promise<void> {
  await run("readwrite", (store) => store.clear());
}

/** Drops backups older than 30 days. */
export async function pruneLocalDrafts(): Promise<void> {
  const db = await database();
  if (!db) return;
  try {
    const request = db.transaction(STORE, "readwrite").objectStore(STORE).openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const value = cursor.value as Partial<LocalDraft<unknown>> | undefined;
      if (expired(String(cursor.key), value?.savedAt)) cursor.delete();
      cursor.continue();
    };
  } catch {
    // best effort
  }
}
