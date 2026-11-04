import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { ArrowLeft, LifeBuoy } from "lucide-react";
import { RecoveredSecrets } from "@/components/security/recover-account";
import { Button } from "@/components/ui/button";
import type { RecoveredResult } from "@/lib/account.functions";
import {
  finishEmailRecovery,
  openRecoveryLink,
  type RecoveryLinkStatus,
} from "@/lib/email.functions";

/**
 * Where the recovery email's link lands: `/recover#t=<token>`. The token sits
 * in the fragment, so it never reaches a server log or a Referer header; this
 * page reads it and posts it.
 */
export const Route = createFileRoute("/recover")({
  head: () => ({
    meta: [{ title: "Recover your account · Identicuz" }, { name: "robots", content: "noindex" }],
  }),
  component: RecoverPage,
});

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function readToken(): string {
  return new URLSearchParams(window.location.hash.slice(1)).get("t") ?? "";
}

function RecoverPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<RecoveryLinkStatus | "loading">("loading");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovered, setRecovered] = useState<RecoveredResult | null>(null);

  useEffect(() => {
    const token = readToken();
    if (!token) {
      setStatus({ state: "invalid" });
      return;
    }
    openRecoveryLink({ data: { token } })
      .then(setStatus)
      .catch((err: unknown) => {
        setError(errorText(err, "Could not open this link. Try again."));
        setStatus({ state: "invalid" });
      });
  }, []);

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      setRecovered(await finishEmailRecovery({ data: { token: readToken() } }));
      // The link is spent; don't leave the token in the address bar or history.
      window.history.replaceState(null, "", window.location.pathname);
    } catch (err) {
      setError(errorText(err, "Could not finish the recovery. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell mx-auto flex w-full max-w-2xl flex-col gap-8">
      <header className="stagger-in flex flex-col gap-3">
        <Link
          to="/library"
          className="inline-flex min-h-9 w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          My creations
        </Link>
        <h1 className="font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          Recover your account
        </h1>
      </header>

      {recovered ? (
        <RecoveredSecrets result={recovered} onDone={() => void navigate({ to: "/library" })} />
      ) : (
        <section className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-border sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-full bg-well text-foreground">
              <LifeBuoy className="size-4" aria-hidden />
            </span>
            <p className="text-base font-medium text-foreground">
              {status === "loading"
                ? "Checking your link…"
                : status.state === "waiting"
                  ? "Recovery scheduled"
                  : status.state === "ready"
                    ? "Ready to set a new passcode"
                    : "This link doesn't work"}
            </p>
          </div>
          {status !== "loading" && status.state === "waiting" ? (
            <p className="text-sm text-muted-foreground" role="status">
              For your safety, the reset waits 72 hours. Come back through the
              same email link after{" "}
              <span className="font-medium text-foreground">
                {format(new Date(status.readyAt), "MMM d, h:mm a")}
              </span>{" "}
              to set a new passcode. If you find your passcode before then,
              unlocking with it cancels this recovery.
            </p>
          ) : null}
          {status !== "loading" && status.state === "ready" ? (
            <>
              <p className="text-sm text-muted-foreground">
                This sets a new passcode and a new recovery key, and signs out
                every device. Your pages stay as they are.
              </p>
              <Button type="button" size="lg" disabled={busy} onClick={() => void finish()}>
                {busy ? "Setting a new passcode…" : "Set a new passcode"}
              </Button>
            </>
          ) : null}
          {status !== "loading" && status.state === "invalid" ? (
            <p className="text-sm text-muted-foreground">
              It may have expired (links work for an hour until opened), been
              cancelled, or already been used. You can start a new recovery
              from My creations.
            </p>
          ) : null}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </section>
      )}
    </main>
  );
}
