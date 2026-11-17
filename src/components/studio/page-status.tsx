import { useId, useState } from "react";
import { Check, Copy, Download, House, KeyRound, LifeBuoy, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SESSION_DAYS } from "@/lib/library";
import { saveBlob } from "@/lib/qr-client";
import type { SaveStatus } from "@/components/studio/use-creation-save";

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
      new Ctor({ id: username, password: passcode, name: `@${username} · Identicuz` }),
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
  const [confirmed, setConfirmed] = useState(false);
  const [offered, setOffered] = useState(false);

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
            {replaced
              ? "Identicuz can't show it again."
              : "The passcode unlocks your pages from any device. Identicuz can't show it again. Next comes your recovery key, in case you lose it."}
          </p>
        </div>
      </div>
      <SecretText label="Passcode">{passcode}</SecretText>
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
        <CopyButton text={passcode} label="Copy passcode" />
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            saveBlob(
              new Blob(
                [
                  `Identicuz username: @${username}\nIdenticuz passcode: ${passcode}\n\nOpen ${window.location.origin}/library and enter it to edit or delete your pages. Each unlock lasts ${SESSION_DAYS} days.\n`,
                ],
                { type: "text/plain;charset=utf-8" },
              ),
              "identicuz-passcode.txt",
            )
          }
        >
          <Download />
          Download .txt
        </Button>
      </div>
      <SavedCheck
        id={checkId}
        checked={confirmed}
        onChange={setConfirmed}
        label="I saved my passcode somewhere safe"
      />
      <Button type="button" variant="outline" disabled={!confirmed} onClick={onDone}>
        Done
      </Button>
    </form>
  );
}

function SecretText({ label, children }: { label: string; children: string }) {
  return (
    <p
      className="select-all break-all rounded-lg bg-well px-4 py-3 text-center font-mono text-lg font-medium tracking-wider text-foreground sm:text-xl"
      aria-label={label}
    >
      {children}
    </p>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Button type="button" variant="outline" onClick={() => void copy()}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : label}
    </Button>
  );
}

function SavedCheck({
  id,
  checked,
  onChange,
  label,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label
      htmlFor={id}
      className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-foreground"
      />
      {label}
    </label>
  );
}

/**
 * Shown once, right after a recovery key was made (or a recovery issued a new
 * one). Not offered to the password manager: saved under the same username,
 * it would overwrite the passcode there.
 */
export function RecoveryKeyCallout({
  recoveryKey,
  username,
  onDone,
}: {
  recoveryKey: string;
  username: string;
  onDone: () => void;
}) {
  const checkId = useId();
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
      role="group"
      aria-labelledby={`${checkId}-title`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <LifeBuoy className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={`${checkId}-title`} className="text-base font-medium text-foreground">
            Save your recovery key
          </h2>
          <p className="text-sm text-muted-foreground">
            If you lose your passcode, this key and @{username} set a new one.
            Keep it apart from your passcode: printed, or in a different app.
            Identicuz can't show it again, and any older key no longer works.
          </p>
        </div>
      </div>
      <SecretText label="Recovery key">{recoveryKey}</SecretText>
      <div className="grid gap-2 sm:grid-cols-2">
        <CopyButton text={recoveryKey} label="Copy recovery key" />
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            saveBlob(
              new Blob(
                [
                  `Identicuz username: @${username}
Identicuz recovery key: ${recoveryKey}

Lost your passcode? Open ${window.location.origin}/library, choose "Lost your passcode?" and enter your username and this key. It sets a new passcode and signs out every device.
`,
                ],
                { type: "text/plain;charset=utf-8" },
              ),
              "identicuz-recovery-key.txt",
            )
          }
        >
          <Download />
          Download .txt
        </Button>
      </div>
      <SavedCheck
        id={checkId}
        checked={confirmed}
        onChange={setConfirmed}
        label="I saved my recovery key somewhere safe"
      />
      <Button type="button" variant="outline" disabled={!confirmed} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

/**
 * Right after sign-up: the passcode (offered to the password manager), then
 * the recovery key. Two screens and two downloads on purpose: a file holding
 * both would be lost or stolen together. `onDone` runs once both were saved.
 */
export function NewAccountSecrets({
  username,
  passcode,
  recoveryKey,
  onDone,
}: {
  username: string;
  passcode: string;
  recoveryKey: string;
  onDone: () => void;
}) {
  const [step, setStep] = useState<"passcode" | "key">("passcode");
  return step === "passcode" ? (
    <PasscodeCallout passcode={passcode} username={username} onDone={() => setStep("key")} />
  ) : (
    <RecoveryKeyCallout recoveryKey={recoveryKey} username={username} onDone={onDone} />
  );
}

/** The status line under the payload choice. */
function saveStatusText({
  status,
  dirty,
  ready,
  saved,
  idleHint,
}: {
  status: SaveStatus;
  dirty: boolean;
  ready: boolean;
  saved: boolean;
  idleHint: string;
}): string {
  if (status === "saving") return "Saving…";
  if (saved) {
    return dirty
      ? "Unsaved changes. Save to update your live page."
      : "All changes saved. The mark opens this page.";
  }
  return ready ? "Not saved yet. Save to get your page address and QR code." : idleHint;
}

/**
 * Whether the page is saved, and anything wrong with it. Save and the other
 * actions live in the dock (and Ctrl+S / ⌘S).
 */
export function PageStatus({
  status,
  dirty,
  ready,
  error,
  saveError,
  conflict,
  onReload,
  onOverwrite,
  note,
  pageUrl,
  localOnly,
  codeTarget = null,
  onMakeHome,
  idleHint,
}: {
  status: SaveStatus;
  dirty: boolean;
  ready: boolean;
  /** A problem with the page itself (announced). */
  error: string | null;
  /** Why the last save failed (a toast has announced it). */
  saveError: string | null;
  conflict: boolean;
  onReload: () => void;
  onOverwrite: () => void;
  note: string | null;
  pageUrl: string | null;
  localOnly: boolean;
  /** What the downloaded code opens: the account's Home page, or this page. */
  codeTarget?: "home" | "page" | null;
  /** Shown for a saved Link Hub that isn't the Home page. */
  onMakeHome?: () => void;
  idleHint: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
        {dirty && pageUrl && status !== "saving" ? (
          <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
        ) : null}
        {saveStatusText({ status, dirty, ready, saved: Boolean(pageUrl), idleHint })}
      </p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {conflict ? (
        <div className="mt-1 flex flex-col gap-2 rounded-lg bg-card px-4 py-3 text-sm shadow-border">
          <p className="text-foreground">
            This page was changed in another tab or on another device since you opened it.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onReload}>
              Load latest version
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onOverwrite}>
              Overwrite with my edits
            </Button>
          </div>
        </div>
      ) : saveError && status === "error" ? (
        <p className="text-sm text-destructive">Not saved: {saveError}</p>
      ) : null}
      {codeTarget ? (
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {codeTarget === "home"
            ? "This code always opens your Home page."
            : "This code always opens this page."}
          {onMakeHome ? (
            <button
              type="button"
              onClick={onMakeHome}
              className="inline-flex min-h-6 items-center gap-1 text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              <House className="size-3" aria-hidden />
              Make this my Home page
            </button>
          ) : null}
        </p>
      ) : null}
      {localOnly && pageUrl ? (
        <p className="text-xs text-destructive">
          This address only works on this computer. Phones can open the page
          once Identicuz is deployed.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Anyone who scans the code can see this page. Your passcode lets you
        edit or delete it later.
      </p>
    </div>
  );
}
