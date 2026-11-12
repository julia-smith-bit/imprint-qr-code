import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  CONFLICT_MESSAGE,
  LOCKED_MESSAGE,
  saveCreation,
  type SaveCreationInput,
  type SaveCreationResult,
} from "@/lib/creations.functions";
import { draftSignature, type DraftCheck } from "@/components/studio/drafts";
import {
  deleteLocalDraft,
  forgetNewPageDrafts,
  writeLocalDraft,
} from "@/components/studio/local-drafts";
import { errorMessage, notify } from "@/lib/toast";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/** Netlify refuses request bodies over 6 MB; stay clear of it. */
const REQUEST_MAX_CHARS = 5_000_000;
const BACKUP_DELAY_MS = 500;

/**
 * Manual saving for a page draft. Edits stay in the browser until Save
 * (one request, no writes while typing); `dirty` says whether there is
 * anything to save. The baseline is what the server holds, in draft form:
 * set by `reset` when a page is opened or started, and after each save.
 *
 * Saves run one at a time, since the first creates the page and returns its
 * id. `generation` changes when the editor loads another page, so a late
 * result for the old one is dropped. Unsaved edits are also kept on this
 * device (`backupKey`) until saved or discarded.
 */
export function useCreationSave<D>(options: {
  active: boolean;
  /** The creator has an account with a username. */
  canSave: boolean;
  draft: D;
  setDraft: Dispatch<SetStateAction<D>>;
  id: string | null;
  setId: (id: string) => void;
  generation: number;
  check: (draft: D) => DraftCheck;
  request: (id: string | null, draft: D) => SaveCreationInput;
  merge: (current: D, sent: D, result: SaveCreationResult) => D;
  /** Where unsaved edits are kept on this device; null while unknown. */
  backupKey: string | null;
  /** Save pressed without an account: show the username step. */
  onNeedsAccount: () => void;
  /** The session ended: unlock My creations (edits stay on this device). */
  onUnlock: () => void;
}) {
  const { draft, request } = options;
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [baseline, setBaseline] = useState<string>(() => draftSignature(draft, request));

  const latest = useRef(options);
  latest.current = options;
  const baselineDraft = useRef<D>(draft);
  const revision = useRef<number | null>(null);
  const inFlight = useRef(false);
  // One toast per editor: each save replaces the last one's outcome.
  const toastId = `save-${useId()}`;
  const failedToast = useRef(false);
  // `save` outlives renders, so it reads the baseline through a ref.
  const baselineSignature = useRef(baseline);
  baselineSignature.current = baseline;
  // The pending device backup, and a count of saves so it's rewritten after
  // each one (edits made while saving must carry the new revision).
  const backupTimer = useRef<number | undefined>(undefined);
  const [saves, setSaves] = useState(0);

  const signature = useMemo(() => draftSignature(draft, request), [draft, request]);
  const dirty = signature !== baseline;
  const checked = options.check(draft);

  /** A page was opened or started: this is what the server holds. */
  const reset = useCallback((next: D, nextRevision: number | null) => {
    baselineDraft.current = next;
    revision.current = nextRevision;
    setBaseline(draftSignature(next, latest.current.request));
    setStatus("idle");
    setSaveError(null);
    // A failed save's toast is moot once another version is open.
    if (failedToast.current) notify.close(toastId);
    failedToast.current = false;
  }, [toastId]);

  /** Restore edits kept on this device, against the revision they started from. */
  const restore = useCallback((saved: D, baseRevision: number | null) => {
    if (baseRevision !== null) revision.current = baseRevision;
    latest.current.setDraft(saved);
  }, []);

  /** Keep the edits on this device right now (before leaving the studio). */
  const backupNow = useCallback(async () => {
    const opts = latest.current;
    if (!opts.backupKey || draftSignature(opts.draft, opts.request) === baselineSignature.current) {
      return;
    }
    await writeLocalDraft(opts.backupKey, {
      v: 1,
      draft: opts.draft,
      baseRevision: opts.id ? revision.current : null,
      savedAt: Date.now(),
    });
  }, []);

  const forgetBackup = useCallback(() => {
    const key = latest.current.backupKey;
    if (key) void deleteLocalDraft(key);
  }, []);

  /** Back to the last saved version (or a blank page if never saved). */
  const discard = useCallback(() => {
    latest.current.setDraft(baselineDraft.current);
    setSaveError(null);
    setStatus("idle");
    forgetBackup();
  }, [forgetBackup]);

  const save = useCallback(
    async (mode: { overwrite?: boolean } = {}): Promise<boolean> => {
      if (inFlight.current) return false;
      const opts = latest.current;
      const sent = opts.draft;
      const result = opts.check(sent);
      if (result.state === "empty") {
        notify.info("Nothing to save yet", {
          description: "Add something to the page first.",
        });
        return false;
      }
      if (result.state === "invalid") {
        notify.warning("Not saved yet", { description: result.error });
        return false;
      }
      if (!opts.canSave) {
        opts.onNeedsAccount();
        return false;
      }
      const sentSignature = draftSignature(sent, opts.request);
      if (opts.id && sentSignature === baselineSignature.current) {
        notify.info("Already saved", { description: "There are no new changes." });
        return true;
      }
      const input: SaveCreationInput = {
        ...opts.request(opts.id, sent),
        ...(opts.id && !mode.overwrite ? { baseRevision: revision.current } : {}),
      };
      if (JSON.stringify(input).length > REQUEST_MAX_CHARS) {
        notify.warning("Too many new photos for one save", {
          description: "Remove a photo or two, save, then add them again.",
        });
        return false;
      }

      const generation = opts.generation;
      const creating = !opts.id;
      inFlight.current = true;
      setStatus("saving");
      try {
        const saved = await notify.promise(saveCreation({ data: input }), {
          loading: creating ? "Creating your page…" : "Saving…",
          success: {
            title: creating ? "Page created" : "Saved",
            description: creating
              ? "Your page and its QR code are live."
              : "Your live page shows these changes.",
          },
          error: (error: unknown) => failure(error, latest.current.onUnlock, save),
        }, { id: toastId });
        failedToast.current = false;
        if (latest.current.generation !== generation) return true;
        // What the server now holds, in draft form, is the new baseline.
        const settled = opts.merge(sent, sent, saved);
        baselineDraft.current = settled;
        revision.current = saved.revision;
        setBaseline(draftSignature(settled, opts.request));
        latest.current.setId(saved.id);
        latest.current.setDraft((current) => latest.current.merge(current, sent, saved));
        setStatus("saved");
        setSaveError(null);
        // A backup queued before this save would carry the old revision (or
        // land in the "new" slot): drop it. Edits made while saving are
        // backed up again, against the new revision (`saves`).
        window.clearTimeout(backupTimer.current);
        setSaves((count) => count + 1);
        // A first save moves the page out of the "new" slot, whatever comes next.
        if (creating && opts.backupKey) void forgetNewPageDrafts(opts.backupKey);
        if (draftSignature(latest.current.draft, opts.request) === sentSignature) {
          forgetBackup();
        }
        return true;
      } catch (error) {
        failedToast.current = true;
        if (latest.current.generation === generation) {
          setStatus("error");
          setSaveError(errorMessage(error, "Could not save. Try again."));
        }
        return false;
      } finally {
        inFlight.current = false;
      }
    },
    [forgetBackup, toastId],
  );

  // Keep unsaved edits on this device, a moment after typing stops.
  useEffect(() => {
    const key = options.backupKey;
    if (!options.active || !dirty || !key) return;
    const timer = window.setTimeout(() => {
      void writeLocalDraft(key, {
        v: 1,
        draft: latest.current.draft,
        baseRevision: latest.current.id ? revision.current : null,
        savedAt: Date.now(),
      });
    }, BACKUP_DELAY_MS);
    backupTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [options.active, options.backupKey, dirty, signature, saves]);

  return {
    status,
    dirty,
    /** Nothing filled in and never saved: there's nothing a save could keep. */
    blankNew: checked.state === "empty" && !options.id,
    /** A problem with the draft itself (shown beside the fields). */
    error: checked.state === "invalid" ? checked.error : null,
    /** Why the last save failed. */
    saveError,
    /** The last save was refused because the page changed elsewhere. */
    conflict: saveError === CONFLICT_MESSAGE,
    note: checked.state === "ready" ? checked.note : null,
    ready: checked.state === "ready",
    save,
    discard,
    reset,
    restore,
    backupNow,
    forgetBackup,
    /** The revision the editor holds (null before the first save). */
    revision: () => revision.current,
  };
}

/** The toast for a failed save, with a way out where there is one. */
function failure(
  error: unknown,
  onUnlock: () => void,
  save: (mode?: { overwrite?: boolean }) => Promise<boolean>,
) {
  const message = errorMessage(error, "Could not save. Try again.");
  if (message === CONFLICT_MESSAGE) {
    return {
      title: "Not saved: the page changed elsewhere",
      description:
        "Replace it with your edits, or load the latest version from the notice in the editor.",
      timeout: 0,
      action: { label: "Overwrite", onClick: () => void save({ overwrite: true }) },
    };
  }
  if (message === LOCKED_MESSAGE) {
    return {
      title: "Not saved: you're signed out",
      description: "Your edits are kept on this device. Unlock My creations, then save.",
      timeout: 0,
      action: { label: "Unlock", onClick: onUnlock },
    };
  }
  return {
    title: "Not saved",
    description: message,
    action: { label: "Try again", onClick: () => void save() },
  };
}
