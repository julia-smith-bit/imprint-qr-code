import { useId, useState } from "react";
import { LifeBuoy } from "lucide-react";
import { PasscodeCallout, RecoveryKeyCallout } from "@/components/studio/page-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recoverWithKey, type RecoveredResult } from "@/lib/account.functions";
import { requestEmailRecovery } from "@/lib/email.functions";
import { cn } from "@/lib/utils";

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * After a recovery: the new passcode first (offered to the password manager),
 * then the new recovery key. `onDone` runs once both were saved.
 */
export function RecoveredSecrets({
  result,
  onDone,
}: {
  result: RecoveredResult;
  onDone: () => void;
}) {
  const [step, setStep] = useState<"passcode" | "key">("passcode");
  return step === "passcode" ? (
    <PasscodeCallout
      passcode={result.passcode}
      username={result.username}
      replaced
      onDone={() => setStep("key")}
    />
  ) : (
    <RecoveryKeyCallout recoveryKey={result.recoveryKey} username={result.username} onDone={onDone} />
  );
}

/** "Lost your passcode?": the recovery key, or (when set up) the email. */
export function RecoverAccount({
  emailAvailable,
  onRecovered,
  onCancel,
}: {
  emailAvailable: boolean;
  onRecovered: () => void;
  onCancel: () => void;
}) {
  const usernameId = useId();
  const secretId = useId();
  const [mode, setMode] = useState<"key" | "email">("key");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovered, setRecovered] = useState<RecoveredResult | null>(null);

  if (recovered) return <RecoveredSecrets result={recovered} onDone={onRecovered} />;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      if (mode === "key") {
        setRecovered(await recoverWithKey({ data: { username, recoveryKey: secret } }));
      } else {
        const result = await requestEmailRecovery({ data: { username, email: secret } });
        setMessage(result.message);
      }
    } catch (err) {
      setError(errorText(err, "Could not recover. Try again."));
    } finally {
      setBusy(false);
    }
  }

  function switchTo(next: "key" | "email") {
    setMode(next);
    setSecret("");
    setError(null);
    setMessage(null);
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-border sm:p-6"
      aria-label="Recover your account"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-well text-foreground">
          <LifeBuoy className="size-4" aria-hidden />
        </span>
        <p className="text-base font-medium text-foreground">Lost your passcode?</p>
      </div>
      {emailAvailable ? (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-well p-1" role="group" aria-label="Recover with">
          {(
            [
              ["key", "Recovery key"],
              ["email", "Email"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => switchTo(value)}
              className={cn(
                "min-h-9 rounded-lg text-sm text-muted-foreground transition-colors duration-quick",
                mode === value && "bg-card text-foreground shadow-border",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {mode === "key"
          ? "Your username and recovery key set a new passcode. Every device is signed out, and you get a new recovery key."
          : "If you confirmed an email, we'll send a link. For your safety the reset happens 72 hours after you open it, and unlocking with your passcode in that time cancels it."}
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor={usernameId}>Username</Label>
        <div className="relative">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
            aria-hidden
          >
            @
          </span>
          <Input
            id={usernameId}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="yourname"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="pl-7"
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={secretId}>{mode === "key" ? "Recovery key" : "Email"}</Label>
        {mode === "key" ? (
          <Input
            id={secretId}
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            className="font-mono uppercase tracking-wider"
          />
        ) : (
          <Input
            id={secretId}
            type="email"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
            placeholder="name@example.com"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
        )}
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="text-sm text-foreground" role="status">
          {message}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="submit"
          disabled={busy || username.trim().length < 3 || secret.trim().length < 5}
        >
          {busy
            ? mode === "key"
              ? "Recovering…"
              : "Sending…"
            : mode === "key"
              ? "Set a new passcode"
              : "Email me a link"}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          Back to unlock
        </Button>
      </div>
    </form>
  );
}
