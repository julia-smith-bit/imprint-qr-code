import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, Copy, Download, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SESSION_DAYS } from "@/lib/library";
import { saveBlob } from "@/lib/qr-client";
import type { SyncStatus } from "@/components/studio/use-creation-sync";

/** Shown once, right after the first save created this creator's library. */
export function PasscodeCallout({
  passcode,
  onDone,
}: {
  passcode: string;
  onDone: () => void;
}) {
  const checkId = useId();
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(passcode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
      aria-labelledby={`${checkId}-title`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={`${checkId}-title`} className="text-base font-medium text-foreground">
            Save your passcode
          </h2>
          <p className="text-sm text-muted-foreground">
            It's the only way to edit or delete your pages later, from any
            device. Imprint can't show it again.
          </p>
        </div>
      </div>
      <p
        className="select-all break-all rounded-lg bg-well px-4 py-3 text-center font-mono text-lg font-medium tracking-wider text-foreground sm:text-xl"
        aria-label="Passcode"
      >
        {passcode}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="outline" onClick={() => void copy()}>
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy passcode"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            saveBlob(
              new Blob(
                [
                  `Imprint passcode: ${passcode}\n\nOpen ${window.location.origin}/library and enter it to edit or delete your pages. Each unlock lasts ${SESSION_DAYS} days.\n`,
                ],
                { type: "text/plain;charset=utf-8" },
              ),
              "imprint-passcode.txt",
            )
          }
        >
          <Download />
          Download .txt
        </Button>
      </div>
      <label
        htmlFor={checkId}
        className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"
      >
        <input
          id={checkId}
          type="checkbox"
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="size-4 accent-foreground"
        />
        I saved my passcode somewhere safe
      </label>
      <Button type="button" disabled={!confirmed} onClick={onDone}>
        Done
      </Button>
    </section>
  );
}

export function PageStatus({
  status,
  error,
  note,
  pageUrl,
  localOnly,
  idleHint,
  onNewPage,
}: {
  status: SyncStatus;
  error: string | null;
  note: string | null;
  pageUrl: string | null;
  localOnly: boolean;
  idleHint: string;
  onNewPage: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground" role="status">
        {status === "saving"
          ? "Saving…"
          : status === "saved"
            ? "Saved. The mark opens this page."
            : idleHint}
      </p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {localOnly && pageUrl ? (
        <p className="text-xs text-destructive">
          This address only works on this computer. Phones can open the page
          once Imprint is deployed.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {pageUrl ? (
          <a
            href={pageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center text-sm text-foreground underline decoration-border underline-offset-4"
          >
            Open page
          </a>
        ) : null}
        <button
          type="button"
          onClick={onNewPage}
          className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
        >
          Start a new page
        </button>
        <Link
          to="/library"
          className="inline-flex min-h-9 items-center text-sm text-muted-foreground underline decoration-border underline-offset-4 hover:text-foreground"
        >
          My creations
        </Link>
      </div>
      <p className="text-xs text-muted-foreground">
        Anyone who scans the code can see this page. Your passcode lets you
        edit or delete it later.
      </p>
    </div>
  );
}
