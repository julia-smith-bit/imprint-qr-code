import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ChartColumn,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  KeyRound,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SESSION_DAYS } from "@/lib/library";
import { saveBlob } from "@/lib/qr-client";
import type { SyncStatus } from "@/components/studio/use-creation-sync";

type PasswordCredentialCtor = new (data: {
  id: string;
  password: string;
  name?: string;
}) => Credential;

/**
 * Hand the login to the browser's password manager (Google Password Manager,
 * iCloud Keychain, Edge…). Chromium browsers support storing it directly;
 * the others offer to save when a login form is submitted and then removed,
 * which is what this form does once the creator presses Done.
 */
async function storeInPasswordManager(username: string, passcode: string): Promise<boolean> {
  const Ctor = (window as { PasswordCredential?: PasswordCredentialCtor }).PasswordCredential;
  if (!Ctor || !navigator.credentials?.store) return false;
  try {
    await navigator.credentials.store(
      new Ctor({ id: username, password: passcode, name: `@${username} · Imprint` }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Shown once, right after the account was created (or its passcode replaced).
 * A real login form, so password managers can save @username + passcode.
 */
export function PasscodeCallout({
  passcode,
  username,
  replaced = false,
  onDone,
}: {
  passcode: string;
  username: string;
  replaced?: boolean;
  onDone: () => void;
}) {
  const checkId = useId();
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [offered, setOffered] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(passcode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    await storeInPasswordManager(username, passcode);
    setOffered(true);
    setConfirmed(true);
  }

  return (
    <form
      onSubmit={(event) => void save(event)}
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
      aria-labelledby={`${checkId}-title`}
    >
      {/* What password managers read: the username and the passcode. */}
      <input
        type="text"
        name="username"
        autoComplete="username"
        defaultValue={username}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
      />
      <input
        type="password"
        name="password"
        autoComplete="new-password"
        defaultValue={passcode}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
      />
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={`${checkId}-title`} className="text-base font-medium text-foreground">
            {replaced ? "Save your new passcode" : "Save your passcode"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {replaced
              ? "Your old passcode no longer works, and your other devices were signed out. "
              : `Welcome, @${username}. `}
            The passcode is the only way to edit or delete your pages later,
            from any device. Imprint can't show it again.
          </p>
        </div>
      </div>
      <p
        className="select-all break-all rounded-lg bg-well px-4 py-3 text-center font-mono text-lg font-medium tracking-wider text-foreground sm:text-xl"
        aria-label="Passcode"
      >
        {passcode}
      </p>
      <Button type="submit">
        {offered ? <Check /> : <ShieldCheck />}
        {offered ? "Sent to your password manager" : "Save to password manager"}
      </Button>
      {offered ? (
        <p className="text-xs text-muted-foreground" role="status">
          If your browser asked to save the password, accept it. It will fill
          in your username and passcode when you unlock My creations.
        </p>
      ) : null}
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
                  `Imprint username: @${username}\nImprint passcode: ${passcode}\n\nOpen ${window.location.origin}/library and enter it to edit or delete your pages. Each unlock lasts ${SESSION_DAYS} days.\n`,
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
      <Button type="button" variant="outline" disabled={!confirmed} onClick={onDone}>
        Done
      </Button>
    </form>
  );
}

export function PageStatus({
  status,
  error,
  note,
  pageUrl,
  pageId = null,
  localOnly,
  idleHint,
  onNewPage,
}: {
  status: SyncStatus;
  error: string | null;
  note: string | null;
  pageUrl: string | null;
  /** The saved page, for its Analytics link. */
  pageId?: string | null;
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
      <div className="mt-2 grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
        {pageUrl ? (
          <Button asChild variant="outline" size="sm">
            <a href={pageUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Open page
            </a>
          </Button>
        ) : null}
        {pageUrl && pageId ? (
          <Button asChild variant="outline" size="sm">
            <Link to="/library" search={{ stats: pageId }}>
              <ChartColumn />
              Analytics
            </Link>
          </Button>
        ) : null}
        <Button type="button" variant="outline" size="sm" onClick={onNewPage}>
          <Plus />
          Start new page
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/library">
            <FolderOpen />
            My creations
          </Link>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Anyone who scans the code can see this page. Your passcode lets you
        edit or delete it later.
      </p>
    </div>
  );
}
