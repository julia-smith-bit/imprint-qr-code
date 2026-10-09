import { useEffect, useId, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  Pencil,
  Trash2,
  UserRound,
} from "lucide-react";
import { MiniMark, imageSrc } from "@/components/public-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deleteCreation,
  getLibrary,
  lockLibrary,
  unlockLibrary,
  type LibraryItem,
} from "@/lib/creations.functions";
import { SESSION_DAYS } from "@/lib/library";

export const Route = createFileRoute("/library")({
  loader: () => getLibrary(),
  staleTime: 0,
  head: () => ({ meta: [{ title: "My creations · Imprint" }] }),
  component: LibraryPage,
});

/**
 * Dates depend on the viewer's time zone and the current time, which the
 * server (UTC) can't know, so they render only after hydration.
 */
function ClientTime({ render }: { render: () => string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(render()), [render]);
  return <span suppressHydrationWarning>{text ?? " "}</span>;
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function LibraryPage() {
  const library = Route.useLoaderData();

  return (
    <main className="page-shell mx-auto flex w-full max-w-2xl flex-col gap-8">
      <header className="stagger-in flex flex-col gap-3">
        <Link
          to="/"
          className="inline-flex min-h-9 w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Studio
        </Link>
        <h1 className="font-display text-4xl leading-tight tracking-display text-foreground sm:text-5xl">
          My creations
        </h1>
        <p className="max-w-md text-base text-muted-foreground">
          Link pages and contact cards you made with Imprint. No account, just
          your passcode.
        </p>
      </header>

      {library.unlocked ? (
        <UnlockedLibrary expiresAt={library.expiresAt} creations={library.creations} />
      ) : (
        <UnlockForm />
      )}
    </main>
  );
}

function UnlockForm() {
  const router = useRouter();
  const inputId = useId();
  const hintId = useId();
  const [passcode, setPasscode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlockLibrary({ data: { passcode } });
      await router.invalidate();
    } catch (err) {
      setError(errorText(err, "Could not unlock. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-border sm:p-6"
    >
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-full bg-well text-foreground">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <p className="text-base font-medium text-foreground">Enter your passcode</p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={inputId}>Passcode</Label>
        <Input
          id={inputId}
          value={passcode}
          onChange={(event) => setPasscode(event.target.value)}
          placeholder="XXXX-XXXX-XXXX-XXXX"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={hintId}
          aria-invalid={Boolean(error)}
          className="font-mono uppercase tracking-wider"
        />
        <p id={hintId} className="text-xs text-muted-foreground">
          Imprint showed it when you saved your first page. It unlocks your
          creations on this device for {SESSION_DAYS} days.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={busy || passcode.trim().length < 8}>
        {busy ? "Unlocking…" : "Unlock"}
      </Button>
    </form>
  );
}

function UnlockedLibrary({
  expiresAt,
  creations,
}: {
  expiresAt: number;
  creations: LibraryItem[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function lock() {
    await lockLibrary();
    await router.invalidate();
  }

  async function remove(item: LibraryItem) {
    const name = item.title || (item.kind === "links" ? "this link page" : "this contact");
    const ok = window.confirm(
      `Delete “${name}”? Its QR code will stop working. This can't be undone.`,
    );
    if (!ok) return;
    setBusyId(item.id);
    setError(null);
    try {
      await deleteCreation({ data: { id: item.id } });
      await router.invalidate();
    } catch (err) {
      setError(errorText(err, "Could not delete. Try again."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Unlocked until{" "}
          <ClientTime render={() => format(expiresAt, "MMM d, h:mm a")} />
        </p>
        <Button type="button" variant="ghost" size="sm" onClick={() => void lock()}>
          <Lock />
          Lock
        </Button>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {creations.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-card px-6 py-10 text-center shadow-border">
          <MiniMark className="size-6 text-muted-foreground" />
          <p className="text-base text-foreground">No creations yet</p>
          <Button asChild variant="outline">
            <Link to="/">Make a page</Link>
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {creations.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-well text-muted-foreground">
                  {item.logoImageId ? (
                    <img
                      src={imageSrc(item.logoImageId)}
                      alt=""
                      className="max-h-12 max-w-12 object-contain"
                    />
                  ) : item.kind === "links" ? (
                    <Link2 className="size-5" aria-hidden />
                  ) : (
                    <UserRound className="size-5" aria-hidden />
                  )}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-base font-medium text-foreground">
                    {item.title || "Untitled"}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {item.kind === "links" ? "Link page" : "Contact"} · edited{" "}
                    <ClientTime
                      render={() =>
                        formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true })
                      }
                    />
                  </span>
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:flex">
                <Button asChild variant="outline" size="sm">
                  <Link to="/" search={{ edit: item.id }}>
                    <Pencil />
                    Edit
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={item.path} target="_blank" rel="noopener noreferrer">
                    <ExternalLink />
                    Open
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busyId === item.id}
                  onClick={() => void remove(item)}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 />
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
