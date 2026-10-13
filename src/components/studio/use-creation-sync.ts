import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  saveCreation,
  type SaveCreationInput,
  type SaveCreationResult,
} from "@/lib/creations.functions";
import type { DraftCheck } from "@/components/studio/drafts";

export type SyncStatus = "idle" | "saving" | "saved" | "error";

const DEBOUNCE_MS = 700;

/**
 * Autosave for a page draft. Saves run one at a time: the first save creates
 * the page and returns its id, so a second save must never race it (that
 * would create a duplicate page). `generation` changes when the editor is
 * reset or loads another page, so late results for the old page are dropped.
 * `canSave` holds a ready draft until the creator has an account (username).
 */
export function useCreationSync<D>(options: {
  active: boolean;
  canSave: boolean;
  draft: D;
  setDraft: Dispatch<SetStateAction<D>>;
  id: string | null;
  setId: (id: string) => void;
  generation: number;
  check: (draft: D) => DraftCheck;
  request: (id: string | null, draft: D) => SaveCreationInput;
  merge: (current: D, sent: D, result: SaveCreationResult) => D;
}) {
  const [status, setStatus] = useState<SyncStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const latest = useRef(options);
  latest.current = options;
  const inFlight = useRef(false);
  const queued = useRef(false);

  async function flush() {
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    const opts = latest.current;
    const sent = opts.draft;
    if (!opts.active || !opts.canSave || opts.check(sent).state !== "ready") return;
    const generation = opts.generation;
    inFlight.current = true;
    try {
      const result = await saveCreation({ data: opts.request(opts.id, sent) });
      if (latest.current.generation === generation) {
        latest.current.setId(result.id);
        // Point the ref at the new id now, so a queued save updates this page.
        latest.current = { ...latest.current, id: result.id };
        latest.current.setDraft((current) => latest.current.merge(current, sent, result));
        setStatus("saved");
        setError(null);
      }
    } catch (err) {
      if (latest.current.generation === generation) {
        setStatus("error");
        setError(
          err instanceof Error && err.message ? err.message : "Could not save. Try again.",
        );
      }
    } finally {
      inFlight.current = false;
      if (queued.current) {
        queued.current = false;
        void flush();
      }
    }
  }

  useEffect(() => {
    if (!options.active) return;
    const result = options.check(options.draft);
    if (result.state === "empty") {
      setStatus("idle");
      setError(null);
      setNote(null);
      return;
    }
    if (result.state === "invalid") {
      setStatus("error");
      setError(result.error);
      setNote(null);
      return;
    }
    setNote(result.note);
    if (!options.canSave) {
      setStatus("idle");
      setError(null);
      return;
    }
    setStatus("saving");
    const timer = window.setTimeout(() => void flush(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // flush reads everything else through `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.active, options.canSave, options.draft, options.generation]);

  return { status, error, note };
}
