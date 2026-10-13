import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  ChartColumn,
  Eye,
  EyeOff,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Pencil,
  RefreshCw,
  Trash2,
  UserRound,
} from "lucide-react";
import { MiniMark, imageSrc } from "@/components/public-page";
import { LibrarySummary } from "@/components/stats/library-summary";
import { Sparkline } from "@/components/stats/sparkline";
import { StatsDrawer } from "@/components/stats/stats-drawer";
import { ClaimUsername } from "@/components/studio/claim-username";
import { PasscodeCallout } from "@/components/studio/page-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lockAllDevices, replacePasscode } from "@/lib/account.functions";
import { formatCount } from "@/lib/analytics";
import { getLibraryStats, type LibraryStats } from "@/lib/analytics.functions";
import { isCreationId } from "@/lib/creations";
import {
  deleteCreation,
  getLibrary,
  lockLibrary,
  unlockLibrary,
  type LibraryItem,
} from "@/lib/creations.functions";
import { SESSION_DAYS } from "@/lib/library";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/library")({
  // ?stats=<id> opens that page's analytics (see StatsDrawer).
  validateSearch: (search: Record<string, unknown>): { stats?: string } =>
    isCreationId(search.stats) ? { stats: search.stats } : {},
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
  const { stats } = Route.useSearch();

  return (
    <main
      className="library-column page-shell mx-auto flex w-full max-w-2xl flex-col gap-8"
      data-panel-open={library.unlocked && stats ? "" : undefined}
    >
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
          {library.unlocked && library.username ? (
            <>
              Signed in as{" "}
              <span className="font-medium text-foreground">@{library.username}</span>.
              Your Link Hubs and contact pages live here.
            </>
          ) : (
            "Link Hubs and contact pages you made with Imprint, unlocked with your passcode."
          )}
        </p>
      </header>

      {library.unlocked ? (
        <UnlockedLibrary
          username={library.username}
          expiresAt={library.expiresAt}
          creations={library.creations}
          statsId={stats ?? null}
        />
      ) : (
        <UnlockForm />
      )}
    </main>
  );
}

/** A login form password managers recognize, so a saved passcode fills in. */
function UnlockForm() {
  const router = useRouter();
  const usernameId = useId();
  const inputId = useId();
  const hintId = useId();
  const [username, setUsername] = useState("");
  const [passcode, setPasscode] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await unlockLibrary({ data: { passcode, username } });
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
        <Label htmlFor={usernameId}>
          Username <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <div className="relative">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
            aria-hidden
          >
            @
          </span>
          <Input
            id={usernameId}
            name="username"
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
        <Label htmlFor={inputId}>Passcode</Label>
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
            aria-describedby={hintId}
            aria-invalid={Boolean(error)}
            className="pr-12 font-mono uppercase tracking-wider"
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
        <p id={hintId} className="text-xs text-muted-foreground">
          Imprint showed it when you created your account. It unlocks your
          creations on this device for {SESSION_DAYS} days. If you saved it in
          your password manager, it fills in for you.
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
  username,
  expiresAt,
  creations,
  statsId,
}: {
  username: string | null;
  expiresAt: number;
  creations: LibraryItem[];
  statsId: string | null;
}) {
  const router = useRouter();
  const navigate = Route.useNavigate();
  const [weekStats, setWeekStats] = useState<LibraryStats | null>(null);
  // Opened from this list (pushed a history entry): closing goes Back.
  const openedHere = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void getLibraryStats({ data: { tz } })
      .then((result) => {
        if (!cancelled) setWeekStats(result);
      })
      .catch(() => {
        // the list works without numbers
      });
    return () => {
      cancelled = true;
    };
  }, [creations]);

  function openStats(id: string) {
    // Switching pages while open replaces, so one Back still closes.
    void navigate({ search: { stats: id }, replace: Boolean(statsId) });
    if (!statsId) openedHere.current = true;
  }

  const closeStats = useCallback(() => {
    if (openedHere.current) {
      openedHere.current = false;
      router.history.back();
    } else {
      void navigate({ search: {}, replace: true });
    }
  }, [navigate, router]);

  const statsItem = statsId ? creations.find((item) => item.id === statsId) : undefined;
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"lock-all" | "replace" | null>(null);
  const [newPasscode, setNewPasscode] = useState<{ passcode: string; username: string } | null>(
    null,
  );

  async function lock() {
    try {
      await lockLibrary();
    } finally {
      await router.invalidate();
    }
  }

  async function lockEverywhere() {
    const ok = window.confirm(
      "Lock My creations on every device, this one included? You'll need your passcode to unlock again.",
    );
    if (!ok) return;
    setBusyAction("lock-all");
    setError(null);
    try {
      await lockAllDevices();
      await router.invalidate();
    } catch (err) {
      setError(errorText(err, "Could not lock your devices. Try again."));
    } finally {
      setBusyAction(null);
    }
  }

  async function replace() {
    const ok = window.confirm(
      "Get a new passcode? Your current passcode stops working and your other devices are locked. Use this if someone else may know your passcode.",
    );
    if (!ok) return;
    setBusyAction("replace");
    setError(null);
    try {
      const result = await replacePasscode();
      setNewPasscode({ passcode: result.passcode, username: result.username });
    } catch (err) {
      setError(errorText(err, "Could not replace your passcode. Try again."));
    } finally {
      setBusyAction(null);
    }
  }

  async function remove(item: LibraryItem) {
    const name = item.title || (item.kind === "links" ? "this Link Hub" : "this contact");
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
      {newPasscode ? (
        <PasscodeCallout
          passcode={newPasscode.passcode}
          username={newPasscode.username}
          replaced
          onDone={() => {
            setNewPasscode(null);
            void router.invalidate();
          }}
        />
      ) : null}

      {!username ? (
        <ClaimUsername mode="claim" onDone={() => void router.invalidate()} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Unlocked until{" "}
          <ClientTime render={() => format(expiresAt, "MMM d, h:mm a")} />
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void lock()}>
          <Lock />
          Lock
        </Button>
      </div>

      {creations.length > 0 ? (
        <LibrarySummary totals={weekStats?.totals ?? null} pageCount={creations.length} />
      ) : null}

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
              className={cn(
                "flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border transition-shadow duration-quick ease-out",
                statsId === item.id && "ring-2 ring-foreground/70",
              )}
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
                    {item.kind === "links" ? "Link Hub" : "Contact"} · edited{" "}
                    <ClientTime
                      render={() =>
                        formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true })
                      }
                    />
                  </span>
                </span>
                <WeekViews
                  stats={weekStats?.pages[item.id]}
                  loading={weekStats === null}
                  className="ml-auto hidden sm:flex"
                />
              </div>
              <WeekViews
                stats={weekStats?.pages[item.id]}
                loading={weekStats === null}
                className="sm:hidden"
              />
              <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openStats(item.id)}
                  aria-pressed={statsId === item.id}
                  className="col-span-3 sm:col-span-1"
                >
                  <ChartColumn />
                  Analytics
                </Button>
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
                  className="text-destructive hover:text-destructive sm:ml-auto"
                >
                  <Trash2 />
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border sm:p-5">
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-medium text-foreground">Security</h2>
          <p className="text-sm text-muted-foreground">
            Think someone else knows your passcode, or signed in on a device you
            don't use anymore? Lock every device, or replace the passcode.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction !== null}
            onClick={() => void lockEverywhere()}
          >
            <LogOut />
            Lock on all devices
          </Button>
          {username ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void replace()}
            >
              <RefreshCw />
              Get a new passcode
            </Button>
          ) : null}
        </div>
      </div>

      <StatsDrawer
        id={statsId}
        page={
          statsItem
            ? {
                title: statsItem.title,
                kind: statsItem.kind,
                logoImageId: statsItem.logoImageId,
                path: statsItem.path,
              }
            : null
        }
        onClose={closeStats}
      />
    </section>
  );
}

/** A page's last 7 days on its card: a sparkline and the view count. */
function WeekViews({
  stats,
  loading,
  className,
}: {
  stats: { views: number; series: number[] } | undefined;
  loading: boolean;
  className?: string;
}) {
  if (loading) {
    return (
      <span className={cn("flex h-5 items-center", className)} aria-hidden>
        <span className="h-4 w-32 animate-pulse rounded-md bg-well motion-reduce:animate-none" />
      </span>
    );
  }
  const views = stats?.views ?? 0;
  return (
    <span className={cn("flex shrink-0 items-center gap-2 text-sm text-muted-foreground", className)}>
      {views > 0 ? (
        <>
          <Sparkline values={stats!.series} className="text-muted-foreground" />
          <span>
            <span className="font-medium text-foreground">{formatCount(views)}</span>{" "}
            {views === 1 ? "view" : "views"} this week
          </span>
        </>
      ) : (
        "No visits this week"
      )}
    </span>
  );
}
