import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowLeft,
  ChartColumn,
  CircleHelp,
  Eye,
  EyeOff,
  ExternalLink,
  House,
  KeyRound,
  Link2,
  Lock,
  Pencil,
  Trash2,
  UserRound,
} from "lucide-react";
import { MiniMark, imageSrc } from "@/components/public-page";
import { LibrarySummary } from "@/components/stats/library-summary";
import { Sparkline } from "@/components/stats/sparkline";
import { StatsDrawer } from "@/components/stats/stats-drawer";
import { RecoverAccount } from "@/components/security/recover-account";
import { SecurityPanel } from "@/components/security/security-panel";
import { CompanyNamePanel } from "@/components/company-name/company-name-panel";
import { ClaimUsername } from "@/components/studio/claim-username";
import { LIBRARY_CHAPTER } from "@/components/tours/chapters";
import { useTourChapter } from "@/components/tours/use-tour-chapter";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { clearLocalDrafts } from "@/components/studio/local-drafts";
import { errorMessage, notify } from "@/lib/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCount } from "@/lib/analytics";
import { getLibraryStats, type LibraryStats } from "@/lib/analytics.functions";
import { isCreationId } from "@/lib/page-view";
import {
  deleteCreation,
  getLibrary,
  lockLibrary,
  setHomeIndexable,
  setHomePage,
  unlockLibrary,
  type HomeSettingsResult,
  type LibraryItem,
} from "@/lib/creations.functions";
import { publicOriginFrom } from "@/lib/hosts";
import {
  forgetLastAccount,
  readLastAccount,
  rememberLastAccount,
  type LastAccount,
} from "@/lib/last-account";
import { SESSION_DAYS } from "@/lib/library";
import { normalizeUsername, isStoredUsernameShape } from "@/lib/username";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/library")({
  // ?stats=<id> opens that page's analytics (see StatsDrawer); ?claim=<name>
  // opens a request for a protected company name (CompanyNamePanel).
  validateSearch: (search: Record<string, unknown>): { stats?: string; claim?: string } => ({
    ...(isCreationId(search.stats) ? { stats: search.stats } : {}),
    ...(typeof search.claim === "string" && isStoredUsernameShape(normalizeUsername(search.claim))
      ? { claim: normalizeUsername(search.claim) }
      : {}),
  }),
  loader: () => getLibrary(),
  staleTime: 0,
  head: () => ({ meta: [{ title: "My creations · Identicuz" }] }),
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
  const { stats, claim } = Route.useSearch();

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
            "Link Hubs and contact pages you made with Identicuz, unlocked with your passcode."
          )}
        </p>
      </header>

      {library.unlocked ? (
        <UnlockedLibrary
          username={library.username}
          expiresAt={library.expiresAt}
          creations={library.creations}
          home={library.home}
          statsId={stats ?? null}
          requestedName={claim ?? null}
        />
      ) : (
        <LockedLibrary emailRecovery={library.emailRecovery} />
      )}
    </main>
  );
}

function LockedLibrary({ emailRecovery }: { emailRecovery: boolean }) {
  const router = useRouter();
  const [recovering, setRecovering] = useState(false);
  return recovering ? (
    <RecoverAccount
      emailAvailable={emailRecovery}
      onRecovered={() => void router.invalidate()}
      onCancel={() => setRecovering(false)}
    />
  ) : (
    <UnlockForm onLost={() => setRecovering(true)} />
  );
}

/** A login form password managers recognize, so a saved passcode fills in. */
function UnlockForm({ onLost }: { onLost: () => void }) {
  const router = useRouter();
  const usernameId = useId();
  const inputId = useId();
  const hintId = useId();
  const [username, setUsername] = useState("");
  const [passcode, setPasscode] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Who last unlocked here, read after hydration (the server can't know).
  const [last, setLast] = useState<LastAccount | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const remembered = readLastAccount();
    if (!remembered) return;
    setLast(remembered);
    setExpired(remembered.expiresAt <= Date.now());
    setUsername((typed) => typed || remembered.username);
  }, []);

  function notYou() {
    forgetLastAccount();
    setLast(null);
    setUsername("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const unlocked = await unlockLibrary({ data: { passcode, username } });
      if (unlocked.username) {
        rememberLastAccount({ username: unlocked.username, expiresAt: unlocked.expiresAt });
      }
      await router.invalidate();
      notify.success("Unlocked", {
        description: unlocked.username ? `Welcome back, @${unlocked.username}.` : undefined,
      });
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
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
          <KeyRound className="size-4" aria-hidden />
        </span>
        <div className="flex min-h-10 flex-col justify-center gap-0.5">
          <p className="text-base font-medium text-foreground">
            {last ? `Welcome back, @${last.username}` : "Enter your passcode"}
          </p>
          {last ? (
            <p className="text-sm text-muted-foreground">
              {expired ? `Your ${SESSION_DAYS}-day session ended. ` : null}
              <button
                type="button"
                onClick={notYou}
                className="underline decoration-border underline-offset-4 hover:text-foreground"
              >
                Not you?
              </button>
            </p>
          ) : null}
        </div>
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
          Identicuz showed it when you created your account. It unlocks your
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
      <Button type="button" variant="ghost" size="sm" onClick={onLost} className="self-center">
        Lost your passcode?
      </Button>
    </form>
  );
}

function UnlockedLibrary({
  username,
  expiresAt,
  creations,
  home: loadedHome,
  statsId,
  requestedName,
}: {
  username: string | null;
  expiresAt: number;
  creations: LibraryItem[];
  home: HomeSettingsResult;
  statsId: string | null;
  requestedName: string | null;
}) {
  const router = useRouter();
  const navigate = Route.useNavigate();
  const [weekStats, setWeekStats] = useState<LibraryStats | null>(null);

  // However this device got here (unlock, sign-up, recovery), the lock screen
  // can greet this account next time.
  useEffect(() => {
    if (username) rememberLastAccount({ username, expiresAt });
  }, [username, expiresAt]);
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
  // Once there's a page to show; not over an open analytics panel.
  const tour = useTourChapter(LIBRARY_CHAPTER, creations.length > 0 && !statsId);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<LibraryItem | null>(null);
  // The Home page, kept here so a change shows at once (the loader catches up).
  const [home, setHome] = useState<HomeSettingsResult>(loadedHome);
  useEffect(() => setHome(loadedHome), [loadedHome]);
  const homeItem = creations.find((item) => item.id === home.homeId) ?? null;

  async function makeHome(item: LibraryItem) {
    setBusyId(item.id);
    try {
      const next = await notify.promise(setHomePage({ data: { id: item.id } }), {
        loading: "Making it your Home page…",
        success: {
          title: "Home page set",
          description: username
            ? `“${itemName(item)}” now opens at /@${username}.`
            : `“${itemName(item)}” is your Home page.`,
        },
        error: (err: unknown) => ({ title: "Not changed", description: errorText(err, "Try again.") }),
      });
      setHome(next);
    } catch {
      // the toast says what went wrong
    } finally {
      setBusyId(null);
    }
  }

  async function changeIndexable(indexable: boolean) {
    const before = home;
    setHome({ ...home, indexable });
    try {
      setHome(await setHomeIndexable({ data: { indexable } }));
      notify.success(indexable ? "Search engines may show it" : "Hidden from search engines", {
        description: indexable
          ? "Your Home page can appear in search results."
          : "Search engines are asked not to show your Home page.",
      });
    } catch (err) {
      setHome(before);
      notify.error("Not changed", { description: errorText(err, "Try again.") });
    }
  }

  async function lock() {
    try {
      await lockLibrary();
      // Signed out on this device: unsaved studio edits kept here go too, and
      // so does the name (Lock is what people use on a shared computer).
      await clearLocalDrafts();
      forgetLastAccount();
      notify.info("Locked on this device", {
        description: "Unlock with your passcode to edit again.",
      });
    } catch (err) {
      notify.error("Could not lock", { description: errorMessage(err) });
    } finally {
      await router.invalidate();
    }
  }

  function itemName(item: LibraryItem): string {
    return item.title || (item.kind === "links" ? "this Link Hub" : "this contact");
  }

  async function remove(item: LibraryItem) {
    setBusyId(item.id);
    try {
      await notify.promise(
        deleteCreation({ data: { id: item.id } }).then(() => router.invalidate()),
        {
          loading: "Deleting…",
          success: { title: "Deleted", description: `“${itemName(item)}” and its QR code are gone.` },
          error: (err: unknown) => ({
            title: "Could not delete",
            description: errorText(err, "Try again."),
          }),
        },
      );
    } catch {
      // the toast says what went wrong
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      {!username ? (
        <ClaimUsername mode="claim" onDone={() => void router.invalidate()} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Unlocked until{" "}
          <ClientTime render={() => format(expiresAt, "MMM d, h:mm a")} />
        </p>
        <div className="flex items-center gap-1">
          {creations.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-haspopup="dialog"
              onClick={tour.start}
            >
              <CircleHelp />
              <span className="sr-only sm:not-sr-only">How it works</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-tour="lock"
            onClick={() => void lock()}
          >
            <Lock />
            Lock
          </Button>
        </div>
      </div>

      {creations.length > 0 ? (
        <LibrarySummary totals={weekStats?.totals ?? null} pageCount={creations.length} />
      ) : null}

      {username && creations.some((item) => item.kind === "links") ? (
        <HomeCard
          username={username}
          home={home}
          homeTitle={homeItem ? homeItem.title : null}
          onIndexableChange={(indexable) => void changeIndexable(indexable)}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={`Delete “${pendingDelete ? itemName(pendingDelete) : ""}”?`}
        description={
          pendingDelete && pendingDelete.id === home.homeId
            ? `This is your Home page. ${username ? `/@${username}` : "Your Home address"} and its QR code will say "Nothing here yet" until you pick another Link Hub as your Home page. This page's own QR code stops working. This can't be undone.`
            : "Its QR code will stop working. This can't be undone."
        }
        cancelLabel="Keep it"
        actions={[
          {
            label: "Delete",
            variant: "default",
            destructive: true,
            onClick: () => {
              const item = pendingDelete;
              setPendingDelete(null);
              if (item) void remove(item);
            },
          },
        ]}
      />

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
          {creations.map((item, index) => (
            <li
              key={item.id}
              data-tour={index === 0 ? "creation" : undefined}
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
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-base font-medium text-foreground">
                      {item.title || "Untitled"}
                    </span>
                    {item.id === home.homeId ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-xs font-medium text-background">
                        <House className="size-3" aria-hidden />
                        Home
                      </span>
                    ) : null}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {item.kind === "links" ? "Link Hub" : "Contact"} · edited{" "}
                    <ClientTime
                      render={() =>
                        formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true })
                      }
                    />
                    {item.kind === "links" && item.id !== home.homeId && username ? (
                      <>
                        {" · "}
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void makeHome(item)}
                          className="text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground disabled:opacity-50"
                        >
                          Make Home page
                        </button>
                      </>
                    ) : null}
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
                  data-tour={index === 0 ? "analytics" : undefined}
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
                  onClick={() => setPendingDelete(item)}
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

      <SecurityPanel username={username} />

      {username ? <CompanyNamePanel requested={requestedName} /> : null}

      {tour.element}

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

/**
 * The account's Home page: its /@name address, which Link Hub it shows, and
 * whether search engines may index it (plans/master-plan.md D11).
 */
function HomeCard({
  username,
  home,
  homeTitle,
  onIndexableChange,
}: {
  username: string;
  home: HomeSettingsResult;
  homeTitle: string | null;
  onIndexableChange: (indexable: boolean) => void;
}) {
  const hideId = useId();
  // The main domain, known only in the browser (studio.identicuz.com shares identicuz.com).
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(publicOriginFrom(window.location.origin)), []);
  const address = origin ? `${origin}/@${username}` : null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-border" data-tour="home">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
          <House className="size-4" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-base font-medium text-foreground">Your Home page</p>
          <p className="text-sm text-muted-foreground">
            {home.homeId ? (
              <>
                <span className="text-foreground">{homeTitle || "Untitled"}</span> opens at{" "}
              </>
            ) : (
              "Pick one of your Link Hubs below to show at "
            )}
            {address ? (
              <a
                href={address}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
              >
                {address.replace(/^https?:\/\//, "")}
              </a>
            ) : (
              <span className="text-foreground">/@{username}</span>
            )}
            {home.homeId ? ". Its QR code always opens your Home page, whichever you pick." : "."}
          </p>
        </div>
      </div>
      {home.homeId ? (
        <label
          htmlFor={hideId}
          className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"
        >
          <input
            id={hideId}
            type="checkbox"
            checked={!home.indexable}
            onChange={(event) => onIndexableChange(!event.target.checked)}
            className="size-4 accent-foreground"
          />
          Hide from search engines
        </label>
      ) : null}
    </div>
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
