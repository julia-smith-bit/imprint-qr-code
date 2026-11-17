import { useEffect, useId, useState } from "react";
import { Check, Copy, ExternalLink, House } from "lucide-react";
import { Button } from "@/components/ui/button";
import { publicOriginFrom } from "@/lib/hosts";
import { cn } from "@/lib/utils";

/**
 * The account's Home page (/@name), offered and explained where people work:
 * the studio after a Link Hub is saved, and My creations. Opt-in by design
 * (contact pages never qualify), so these panels say what it is and why it's
 * worth one click.
 */

/** The main domain, known only in the browser: studio.identicuz.com shares identicuz.com. */
function useMainOrigin(): string | null {
  const [origin, setOrigin] = useState<string | null>(null);
  useEffect(() => setOrigin(publicOriginFrom(window.location.origin)), []);
  return origin;
}

function homeAddress(
  origin: string | null,
  username: string,
): { href: string | null; label: string } {
  const href = origin ? `${origin}/@${username}` : null;
  return { href, label: href ? href.replace(/^https?:\/\//, "") : `/@${username}` };
}

function CopyAddress({ href }: { href: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
      {copied ? <Check /> : <Copy />}
      {copied ? "Copied" : "Copy link"}
    </Button>
  );
}

/** The /@name address itself, set large: the thing a Home page gives you. */
function AddressPlate({ label, live }: { label: string; live: boolean }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-well px-4 py-3">
      <span className="break-all font-display text-2xl leading-tight tracking-display text-foreground sm:text-3xl">
        {label}
      </span>
      <span className={cn("text-xs", live ? "text-foreground" : "text-muted-foreground")}>
        {live ? "Live" : "Not set up yet"}
      </span>
    </p>
  );
}

const WHY =
  "One address to share anywhere: your bio, business cards, email signature. Its QR code never changes, so if you switch your Home page later, every printed code follows.";

export type HomeChoice = { id: string; title: string };

/**
 * My creations, before there's a Home page: the setup panel. With one Link Hub
 * it's a single button; with more, a short choice first.
 */
export function HomeSetupPanel({
  username,
  linkHubs,
  busy,
  onMake,
}: {
  username: string;
  linkHubs: HomeChoice[];
  busy: boolean;
  onMake: (id: string) => void;
}) {
  const titleId = useId();
  const origin = useMainOrigin();
  const address = homeAddress(origin, username);
  const [chosen, setChosen] = useState<string>(linkHubs[0]?.id ?? "");
  // A deleted page can't stay chosen.
  useEffect(() => {
    if (!linkHubs.some((hub) => hub.id === chosen)) setChosen(linkHubs[0]?.id ?? "");
  }, [linkHubs, chosen]);
  const single = linkHubs.length === 1 ? linkHubs[0] : null;
  const name = (hub: HomeChoice) => hub.title || "Untitled";

  return (
    <section
      aria-labelledby={titleId}
      data-tour="home"
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <House className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base font-medium text-foreground">
            Give @{username} a public Home page
          </h2>
          <p className="max-w-prose text-sm text-muted-foreground">{WHY}</p>
        </div>
      </div>

      <AddressPlate label={address.label} live={false} />

      {single ? (
        <Button
          type="button"
          disabled={busy}
          onClick={() => onMake(single.id)}
          className="self-start"
        >
          <House />
          {busy ? "Setting it up…" : `Make “${name(single)}” my Home page`}
        </Button>
      ) : (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm text-foreground">Which Link Hub should it show?</legend>
          <div className="flex flex-col gap-2">
            {linkHubs.map((hub) => (
              <label
                key={hub.id}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 text-sm text-foreground transition-colors duration-quick ease-out hover:border-foreground/40 has-[:checked]:border-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type="radio"
                  name={`${titleId}-hub`}
                  value={hub.id}
                  checked={chosen === hub.id}
                  onChange={() => setChosen(hub.id)}
                  className="size-4 accent-foreground focus-visible:outline-none"
                />
                <span className="truncate">{name(hub)}</span>
              </label>
            ))}
          </div>
          <Button
            type="button"
            disabled={busy || !chosen}
            onClick={() => onMake(chosen)}
            className="self-start"
          >
            <House />
            {busy ? "Setting it up…" : "Make it my Home page"}
          </Button>
        </fieldset>
      )}
      <p className="text-xs text-muted-foreground">
        Only Link Hubs can be a Home page. Contact pages stay on their private addresses.
      </p>
    </section>
  );
}

/** My creations, once there's a Home page: where it lives, and its search setting. */
export function HomeLiveCard({
  username,
  homeTitle,
  indexable,
  onIndexableChange,
}: {
  username: string;
  homeTitle: string | null;
  indexable: boolean;
  onIndexableChange: (indexable: boolean) => void;
}) {
  const titleId = useId();
  const hideId = useId();
  const origin = useMainOrigin();
  const address = homeAddress(origin, username);
  return (
    <section
      aria-labelledby={titleId}
      data-tour="home"
      className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-border sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <House className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base font-medium text-foreground">
            Your Home page
          </h2>
          <p className="max-w-prose text-sm text-muted-foreground">
            It shows <span className="text-foreground">“{homeTitle || "Untitled"}”</span>. Its QR
            code always opens your Home page, so use Set as Home on another Link Hub to switch.
          </p>
        </div>
      </div>
      <AddressPlate label={address.label} live />
      {address.href ? (
        <div className="flex flex-wrap gap-2">
          <CopyAddress href={address.href} />
          <Button asChild variant="outline" size="sm">
            <a href={address.href} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Open
            </a>
          </Button>
        </div>
      ) : null}
      <label
        htmlFor={hideId}
        className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground"
      >
        <input
          id={hideId}
          type="checkbox"
          checked={!indexable}
          onChange={(event) => onIndexableChange(!event.target.checked)}
          className="size-4 accent-foreground"
        />
        Hide from search engines
      </label>
    </section>
  );
}

const LATER_KEY = "identicuz-home-prompt-later";

function readLater(): boolean {
  try {
    return localStorage.getItem(LATER_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The studio, under a saved Link Hub:
 * - none: no Home page yet; the full offer, which "Not now" shrinks to one line
 * - other: another Link Hub is the Home page; one line offers to switch
 * - this: this page is the Home page; its address and a copy button
 */
export function StudioHomePrompt({
  username,
  state,
  busy,
  onMake,
}: {
  username: string;
  state: "none" | "other" | "this";
  busy: boolean;
  onMake: () => void;
}) {
  const titleId = useId();
  const origin = useMainOrigin();
  const address = homeAddress(origin, username);
  // Read after hydration; a "Not now" lasts on this device until a Home page exists.
  const [later, setLater] = useState(false);
  useEffect(() => setLater(readLater()), []);

  function notNow() {
    setLater(true);
    try {
      localStorage.setItem(LATER_KEY, "1");
    } catch {
      // storage blocked: it stays small for this visit
    }
  }

  if (state === "this") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-well px-4 py-3 text-sm">
        <House className="size-4 shrink-0 text-foreground" aria-hidden />
        <span className="text-foreground">
          This is your Home page at{" "}
          {address.href ? (
            <a
              href={address.href}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all font-medium underline decoration-border underline-offset-4 hover:decoration-foreground"
            >
              {address.label}
            </a>
          ) : (
            <span className="font-medium">{address.label}</span>
          )}
        </span>
        {address.href ? (
          <span className="sm:ml-auto">
            <CopyAddress href={address.href} />
          </span>
        ) : null}
      </div>
    );
  }

  if (state === "other" || later) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border px-4 py-3 text-sm">
        <House className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="text-muted-foreground">
          {state === "other"
            ? `Another Link Hub is your Home page at /@${username}.`
            : `No Home page yet: /@${username} shows nothing.`}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={onMake}
          className="sm:ml-auto"
        >
          <House />
          {busy
            ? "Setting it up…"
            : state === "other"
              ? "Make this my Home page instead"
              : "Make this my Home page"}
        </Button>
      </div>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-2xl border border-foreground/15 bg-card p-4 shadow-border sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <House className="size-4" aria-hidden />
        </span>
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="text-base font-medium text-foreground">
            Make this your Home page
          </h2>
          <p className="max-w-prose text-sm text-muted-foreground">{WHY}</p>
        </div>
      </div>
      <AddressPlate label={address.label} live={false} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy} onClick={onMake}>
          <House />
          {busy ? "Setting it up…" : "Make this my Home page"}
        </Button>
        <Button type="button" variant="ghost" onClick={notNow}>
          Not now
        </Button>
      </div>
    </section>
  );
}
