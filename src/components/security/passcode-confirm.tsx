import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Asks for the current passcode before a sensitive action. An unlocked
 * browser alone isn't proof: it may be borrowed, shared or left open.
 * A login-shaped field, so a saved passcode fills in.
 */
export function PasscodeConfirm({
  title,
  description,
  confirmLabel,
  busyLabel,
  children,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel: string;
  /** Extra fields shown above the passcode (e.g. the email to add). */
  children?: React.ReactNode;
  onConfirm: (passcode: string) => Promise<void>;
  onCancel: () => void;
}) {
  const inputId = useId();
  const [passcode, setPasscode] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onConfirm(passcode);
    } catch (err) {
      setError(errorText(err, "That didn't work. Try again."));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-3 rounded-xl bg-well p-4"
      aria-label={title}
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>Current passcode</Label>
        <div className="relative">
          <Input
            id={inputId}
            name="password"
            type={visible ? "text" : "password"}
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            placeholder="XXXX-XXXX-XXXX-XXXX"
            autoComplete="current-password"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={Boolean(error)}
            className="bg-card pr-12 font-mono uppercase tracking-wider"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setVisible((value) => !value)}
            aria-label={visible ? "Hide passcode" : "Show passcode"}
            aria-pressed={visible}
            className="absolute inset-y-0 right-0 text-muted-foreground"
          >
            {visible ? <EyeOff /> : <Eye />}
          </Button>
        </div>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button type="submit" size="sm" disabled={busy || passcode.trim().length < 8}>
          {busy ? busyLabel : confirmLabel}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
