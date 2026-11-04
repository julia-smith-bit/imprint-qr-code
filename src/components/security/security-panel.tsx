import { useCallback, useEffect, useId, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import { LifeBuoy, LogOut, Mail, RefreshCw, ShieldAlert } from "lucide-react";
import { PasscodeConfirm } from "@/components/security/passcode-confirm";
import { PasscodeCallout, RecoveryKeyCallout } from "@/components/studio/page-status";
import { clearLocalDrafts } from "@/components/studio/local-drafts";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  cancelRecovery,
  createRecoveryKey,
  getSecurityOverview,
  lockAllDevices,
  replacePasscode,
  type SecurityOverview,
} from "@/lib/account.functions";
import type { SecurityEventKind } from "@/lib/account-security";
import { addEmail, removeEmail, verifyEmail } from "@/lib/email.functions";
import { notify } from "@/lib/toast";

const EVENT_LABELS: Record<SecurityEventKind, string> = {
  passcode_replaced: "Passcode replaced",
  all_devices_locked: "Locked on all devices",
  recovery_key_created: "New recovery key made",
  recovery_key_used: "Recovered with the recovery key",
  passkey_added: "Passkey added",
  passkey_removed: "Passkey removed",
  email_added: "Email confirmed",
  email_removed: "Email removed",
  email_recovery_started: "Recovery by email started",
  email_recovery_cancelled: "Recovery by email cancelled",
  email_recovery_used: "Recovered by email",
  company_name_granted: "Company name granted",
  company_name_revoked: "Company name withdrawn",
};

type Action = "replace" | "recovery-key" | "add-email" | "verify-email" | "remove-email";

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * My creations → Security: lock every device, replace the passcode, the
 * recovery key, the optional email, and what happened recently. Sensitive
 * actions ask for the current passcode first (see PasscodeConfirm).
 */
export function SecurityPanel({ username }: { username: string | null }) {
  const router = useRouter();
  const [overview, setOverview] = useState<SecurityOverview | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [newPasscode, setNewPasscode] = useState<string | null>(null);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [confirmLock, setConfirmLock] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setOverview(await getSecurityOverview());
    } catch {
      // The buttons below still work without the overview.
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(task: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (err) {
      setError(errorText(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function lockEverywhere() {
    await run(async () => {
      await lockAllDevices();
      // This device is signed out too: unsaved studio edits kept here go.
      await clearLocalDrafts();
      notify.success("Locked on every device", {
        description: "Unlock with your passcode to edit again.",
      });
      await router.invalidate();
    }, "Could not lock your devices. Try again.");
  }

  function finish() {
    setAction(null);
    void refresh();
  }

  if (newPasscode && username) {
    return (
      <PasscodeCallout
        passcode={newPasscode}
        username={username}
        replaced
        onDone={() => {
          setNewPasscode(null);
          void refresh();
          void router.invalidate();
        }}
      />
    );
  }
  if (newRecoveryKey && username) {
    return (
      <RecoveryKeyCallout
        recoveryKey={newRecoveryKey}
        username={username}
        onDone={() => {
          setNewRecoveryKey(null);
          void refresh();
        }}
      />
    );
  }

  const email = overview?.email ?? null;

  return (
    <section
      className="mt-4 flex flex-col gap-5 rounded-2xl bg-card p-4 shadow-border sm:p-5"
      aria-labelledby="security-title"
    >
      <div className="flex flex-col gap-1">
        <h2 id="security-title" className="text-base font-medium text-foreground">
          Security
        </h2>
        <p className="text-sm text-muted-foreground">
          Think someone else knows your passcode, or signed in on a device you
          don't use anymore? Lock every device, or replace the passcode.
        </p>
      </div>

      {overview?.pendingRecovery ? (
        <Notice tone="alert">
          <p>
            A recovery by email is scheduled for{" "}
            <span className="font-medium">
              {format(new Date(overview.pendingRecovery.readyAt), "MMM d, h:mm a")}
            </span>
            . It would set a new passcode and sign out every device. Wasn't you?
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await cancelRecovery();
                await refresh();
                notify.success("Recovery cancelled", {
                  description: "Your passcode keeps working.",
                });
              }, "Could not cancel the recovery. Try again.")
            }
          >
            Cancel the recovery
          </Button>
        </Notice>
      ) : null}

      {overview?.frozenUntil ? (
        <Notice tone="info">
          <p>
            Your account was just recovered, so email changes are paused until{" "}
            <span className="font-medium">
              {format(new Date(overview.frozenUntil), "MMM d, h:mm a")}
            </span>
            . This protects you if someone else did the recovery.
          </p>
        </Notice>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => setConfirmLock(true)}
        >
          <LogOut />
          Lock on all devices
        </Button>
        <ConfirmDialog
          open={confirmLock}
          onOpenChange={setConfirmLock}
          title="Lock every device?"
          description="My creations locks everywhere, this device included. You'll need your passcode to unlock again."
          cancelLabel="Cancel"
          actions={[
            {
              label: "Lock all devices",
              variant: "default",
              onClick: () => {
                setConfirmLock(false);
                void lockEverywhere();
              },
            },
          ]}
        />
        {username ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            aria-expanded={action === "replace"}
            onClick={() => setAction(action === "replace" ? null : "replace")}
          >
            <RefreshCw />
            Get a new passcode
          </Button>
        ) : null}
      </div>
      {action === "replace" ? (
        <PasscodeConfirm
          title="Get a new passcode"
          description="Your current passcode stops working and your other devices are locked. Your pages, recovery key and email stay."
          confirmLabel="Replace passcode"
          busyLabel="Replacing…"
          onCancel={() => setAction(null)}
          onConfirm={async (passcode) => {
            const result = await replacePasscode({ data: { proof: { passcode } } });
            setAction(null);
            setNewPasscode(result.passcode);
          }}
        />
      ) : null}

      {username ? (
        <div className="flex flex-col gap-3 border-t border-foreground/10 pt-4" data-tour="recovery">
          <Row
            icon={<LifeBuoy className="size-4" aria-hidden />}
            title="Recovery key"
            text={
              overview === null
                ? "Checking…"
                : overview.hasRecoveryKey && overview.recoveryKeyCreatedAt
                  ? `Made ${format(new Date(overview.recoveryKeyCreatedAt), "MMM d, yyyy")}. With your username, it sets a new passcode if you lose this one.`
                  : "Not made yet. Without one, a lost passcode means losing your pages and your username."
            }
            warn={overview !== null && !overview.hasRecoveryKey}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || overview === null}
              aria-expanded={action === "recovery-key"}
              onClick={() => setAction(action === "recovery-key" ? null : "recovery-key")}
            >
              {overview?.hasRecoveryKey ? "Replace key" : "Make a recovery key"}
            </Button>
          </Row>
          {action === "recovery-key" ? (
            <PasscodeConfirm
              title={overview?.hasRecoveryKey ? "Replace your recovery key" : "Make a recovery key"}
              description={
                overview?.hasRecoveryKey
                  ? "Your current recovery key stops working."
                  : "You'll see it once. Keep it apart from your passcode."
              }
              confirmLabel="Show my recovery key"
              busyLabel="Making…"
              onCancel={() => setAction(null)}
              onConfirm={async (passcode) => {
                const result = await createRecoveryKey({ data: { proof: { passcode } } });
                setAction(null);
                setNewRecoveryKey(result.recoveryKey);
              }}
            />
          ) : null}
        </div>
      ) : null}

      {username && overview?.emailAvailable ? (
        <div className="flex flex-col gap-3 border-t border-foreground/10 pt-4">
          <Row
            icon={<Mail className="size-4" aria-hidden />}
            title="Email (optional)"
            text={
              email?.verified
                ? `${email.masked} gets security alerts, and can recover your account after a 72-hour wait.`
                : email
                  ? `Waiting for the code sent to ${email.masked}.`
                  : "Get alerts when your passcode changes, and a last way back in if you lose both your passcode and recovery key. Identicuz stores it encrypted."
            }
          >
            {email?.verified ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || Boolean(overview.frozenUntil)}
                aria-expanded={action === "remove-email"}
                onClick={() => setAction(action === "remove-email" ? null : "remove-email")}
              >
                Remove
              </Button>
            ) : email ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                aria-expanded={action === "verify-email"}
                onClick={() => {
                  setSentTo(email.masked);
                  setAction(action === "verify-email" ? null : "verify-email");
                }}
              >
                Enter code
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || Boolean(overview.frozenUntil)}
                aria-expanded={action === "add-email"}
                onClick={() => setAction(action === "add-email" ? null : "add-email")}
              >
                Add email
              </Button>
            )}
          </Row>
          {action === "add-email" ? (
            <PasscodeConfirm
              title="Add an email"
              description="We'll send a six-digit code to confirm it."
              confirmLabel="Send code"
              busyLabel="Sending…"
              onCancel={() => setAction(null)}
              onConfirm={async (passcode) => {
                const result = await addEmail({
                  data: { email: emailDraft, proof: { passcode } },
                });
                setSentTo(result.sentTo);
                setAction("verify-email");
                notify.info("Code sent", { description: `Check ${result.sentTo} for six digits.` });
                void refresh();
              }}
            >
              <EmailField value={emailDraft} onChange={setEmailDraft} />
            </PasscodeConfirm>
          ) : null}
          {action === "verify-email" ? (
            <VerifyEmailForm
              sentTo={sentTo}
              onVerified={() => {
                notify.success("Email confirmed", {
                  description: "It now gets security alerts.",
                });
                finish();
              }}
              onResend={() => setAction("add-email")}
              onCancel={() => setAction(null)}
            />
          ) : null}
          {action === "remove-email" ? (
            <PasscodeConfirm
              title="Remove your email"
              description="It stops getting security alerts and can no longer recover your account."
              confirmLabel="Remove email"
              busyLabel="Removing…"
              onCancel={() => setAction(null)}
              onConfirm={async (passcode) => {
                await removeEmail({ data: { proof: { passcode } } });
                notify.success("Email removed");
                finish();
              }}
            />
          ) : null}
        </div>
      ) : null}

      {overview && overview.events.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-foreground/10 pt-4">
          <h3 className="text-sm font-medium text-foreground">Recent activity</h3>
          <ul className="flex flex-col gap-1.5">
            {overview.events.map((event, index) => (
              <li
                key={`${event.at}-${index}`}
                className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"
              >
                <span className="text-foreground">{EVENT_LABELS[event.kind] ?? event.kind}</span>
                <span className="text-muted-foreground">
                  {formatDistanceToNow(new Date(event.at), { addSuffix: true })}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            Something here you didn't do? Get a new passcode and a new recovery key.
          </p>
        </div>
      ) : null}
    </section>
  );
}

function Row({
  icon,
  title,
  text,
  warn = false,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  warn?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
          {icon}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className={warn ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
            {text}
          </p>
        </div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Notice({ tone, children }: { tone: "alert" | "info"; children: React.ReactNode }) {
  return (
    <div
      className={
        tone === "alert"
          ? "flex flex-col gap-3 rounded-xl border border-destructive/40 bg-well p-4 text-sm text-foreground"
          : "flex flex-col gap-3 rounded-xl bg-well p-4 text-sm text-foreground"
      }
      role={tone === "alert" ? "alert" : "status"}
    >
      <div className="flex items-start gap-3">
        <ShieldAlert
          className={tone === "alert" ? "mt-0.5 size-4 shrink-0 text-destructive" : "mt-0.5 size-4 shrink-0"}
          aria-hidden
        />
        <div className="flex flex-col items-start gap-3">{children}</div>
      </div>
    </div>
  );
}

function EmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Email</Label>
      <Input
        id={id}
        type="email"
        name="email"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="name@example.com"
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="bg-card"
      />
    </div>
  );
}

function VerifyEmailForm({
  sentTo,
  onVerified,
  onResend,
  onCancel,
}: {
  sentTo: string | null;
  onVerified: () => void;
  onResend: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyEmail({ data: { code } });
      onVerified();
    } catch (err) {
      setError(errorText(err, "Could not confirm the code. Try again."));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-3 rounded-xl bg-well p-4"
      aria-label="Confirm your email"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>
          Code{sentTo ? <span className="font-normal text-muted-foreground"> sent to {sentTo}</span> : null}
        </Label>
        <Input
          id={id}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={7}
          aria-invalid={Boolean(error)}
          className="bg-card font-mono tracking-widest"
        />
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button type="submit" size="sm" disabled={busy || code.replace(/\D/g, "").length !== 6}>
          {busy ? "Confirming…" : "Confirm"}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onResend}
          className="col-span-2"
        >
          Send a new code
        </Button>
      </div>
    </form>
  );
}
