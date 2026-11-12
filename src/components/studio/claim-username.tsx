import { useEffect, useId, useState } from "react";
import { AtSign, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  checkUsername,
  claimUsername,
  createAccount,
  type UsernameCheck,
} from "@/lib/account.functions";
import { USERNAME_MAX, normalizeUsername, usernameProblem } from "@/lib/username";

const CHECK_DELAY_MS = 400;

/** A new account carries its passcode and recovery key; a claimed name carries neither. */
export type AccountCreated = {
  username: string;
  passcode?: string;
  recoveryKey?: string;
  /** When the new account's session ends. */
  expiresAt?: number;
};

/**
 * Step one for a new creator ("create": makes the account and its passcode),
 * or a one-time step for a library made before usernames ("claim").
 */
export function ClaimUsername({
  mode,
  onDone,
}: {
  mode: "create" | "claim";
  onDone: (result: AccountCreated) => void;
}) {
  const inputId = useId();
  const hintId = useId();
  const statusId = useId();
  const [value, setValue] = useState("");
  const [check, setCheck] = useState<UsernameCheck | null>(null);
  const [busy, setBusy] = useState(false);

  const username = normalizeUsername(value);
  const localProblem = username ? usernameProblem(username) : null;
  const current = check?.username === username ? check : null;
  const ready = !busy && !localProblem && current?.state === "available";

  useEffect(() => {
    if (!username || usernameProblem(username)) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkUsername({ data: { username } })
        .then((result) => {
          if (!cancelled) setCheck(result);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setCheck({
            username,
            state: "invalid",
            message:
              err instanceof Error && err.message ? err.message : "Could not check. Try again.",
          });
        });
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      const result =
        mode === "create"
          ? await createAccount({ data: { username } })
          : await claimUsername({ data: { username } });
      onDone(result);
    } catch (err) {
      // Shown in the status line until the name is edited (e.g. taken meanwhile).
      setCheck({
        username,
        state: "invalid",
        message: err instanceof Error && err.message ? err.message : "Could not save. Try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  const status = localProblem
    ? { tone: "error" as const, text: localProblem }
    : !username
      ? null
      : !current
        ? { tone: "muted" as const, text: "Checking…" }
        : current.state === "available"
          ? { tone: "ok" as const, text: `@${username} is available` }
          : { tone: "error" as const, text: current.message ?? "Try another username." };
  // A company's own name: tell its people how to get it.
  const companyNote =
    current?.state === "protected" && current.company?.exact
      ? `Represent ${current.company.name}? Pick another username for now, then request @${current.company.handle} in My creations.`
      : null;

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
      aria-labelledby={`${inputId}-title`}
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <AtSign className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={`${inputId}-title`} className="text-base font-medium text-foreground">
            {mode === "create" ? "Choose a username to save your page" : "Choose your username"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {mode === "create"
              ? "It names your Identicuz account. Next you'll get a passcode that unlocks your pages from any device, and a recovery key in case you lose it."
              : "Identicuz accounts now have a username. Pick yours to keep saving pages."}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>Username</Label>
        <div className="relative">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
            aria-hidden
          >
            @
          </span>
          <Input
            id={inputId}
            name="username"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={USERNAME_MAX + 2}
            placeholder="yourname"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-describedby={`${statusId} ${hintId}`}
            aria-invalid={status?.tone === "error"}
            className="pl-7"
          />
        </div>
        <p
          id={statusId}
          className={
            status?.tone === "error"
              ? "text-sm text-destructive"
              : status?.tone === "ok"
                ? "inline-flex items-center gap-1.5 text-sm text-foreground"
                : "text-sm text-muted-foreground"
          }
          role="status"
        >
          {status?.tone === "ok" ? <Check className="size-4" aria-hidden /> : null}
          {status?.text ?? ""}
        </p>
        {companyNote ? <p className="text-sm text-muted-foreground">{companyNote}</p> : null}
        <p id={hintId} className="text-xs text-muted-foreground">
          3–30 letters, numbers, hyphens or underscores, starting with a letter.
          It can't be changed later.
        </p>
      </div>
      <Button type="submit" disabled={!ready}>
        {busy
          ? "Saving…"
          : mode === "create"
            ? "Create account & save page"
            : "Save username"}
      </Button>
    </form>
  );
}
