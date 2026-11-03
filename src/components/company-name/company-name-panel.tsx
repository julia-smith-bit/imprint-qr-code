import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BadgeCheck, Building2, Check, Copy, Globe, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  checkOrgClaimDns,
  confirmOrgClaimEmail,
  getOwnClaim,
  lookupProtectedHandle,
  resendOrgClaimCode,
  startOrgClaim,
  withdrawOrgClaim,
  type OwnClaimState,
  type ProtectedHandleInfo,
} from "@/lib/org-claims.functions";
import { notify } from "@/lib/toast";
import { normalizeUsername } from "@/lib/username";

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** "Adobe Inc." already ends a sentence; "Walmart" needs the period. */
function sentenceEnd(name: string): string {
  return name.endsWith(".") ? name : `${name}.`;
}

/**
 * "Company name" in My creations: a company's own people request its
 * protected name (plans/protected-names.md, phase C). Hidden until email is
 * set up, since the work email is one of the proofs.
 */
export function CompanyNamePanel({ requested }: { requested: string | null }) {
  const [state, setState] = useState<OwnClaimState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(Boolean(requested));
  const sectionRef = useRef<HTMLElement>(null);

  const refresh = useCallback(async () => {
    try {
      setState(await getOwnClaim());
    } catch (err) {
      setError(errorText(err, "Could not load your request."));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (requested && state?.available) {
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [requested, state?.available]);

  if (!state?.available) return null;
  const claim = state.claim;
  const closed = !claim || ["rejected", "revoked"].includes(claim.status);

  return (
    <section
      ref={sectionRef}
      className="mt-4 flex scroll-mt-6 flex-col gap-5 rounded-2xl bg-card p-4 shadow-border sm:p-5"
      aria-labelledby="company-name-title"
    >
      <div className="flex flex-col gap-1">
        <h2 id="company-name-title" className="text-base font-medium text-foreground">
          Company name
        </h2>
        <p className="text-sm text-muted-foreground">
          Names of large companies and brands are protected, so nobody can pose as them. If
          you represent one, you can request its name for this account.
        </p>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {claim && !closed ? (
        <ClaimProgress state={state} onChange={refresh} />
      ) : (
        <>
          {claim?.status === "rejected" || claim?.status === "revoked" ? (
            <p className="rounded-xl bg-well p-4 text-sm text-foreground" role="status">
              {claim.status === "rejected"
                ? `Your request for @${claim.handle} was declined.`
                : `@${claim.handle} was withdrawn from this account.`}
              {claim.reviewerNote ? ` ${claim.reviewerNote}` : ""}
            </p>
          ) : null}
          {formOpen ? (
            <RequestForm
              initialHandle={requested ?? ""}
              priceLabel={state.priceLabel}
              onCancel={() => setFormOpen(false)}
              onStarted={() => {
                setFormOpen(false);
                void refresh();
              }}
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => setFormOpen(true)}
            >
              <Building2 />
              Request a company name
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function RequestForm({
  initialHandle,
  priceLabel,
  onCancel,
  onStarted,
}: {
  initialHandle: string;
  priceLabel: string;
  onCancel: () => void;
  onStarted: () => void;
}) {
  const handleId = useId();
  const companyId = useId();
  const nameId = useId();
  const titleId = useId();
  const emailId = useId();
  const authorizedId = useId();
  const [handle, setHandle] = useState(initialHandle);
  const [info, setInfo] = useState<ProtectedHandleInfo | null>(null);
  const [companyKey, setCompanyKey] = useState("");
  const [requesterName, setRequesterName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [email, setEmail] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalized = normalizeUsername(handle);
  useEffect(() => {
    if (!normalized) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void lookupProtectedHandle({ data: { handle: normalized } })
        .then((result) => {
          if (cancelled) return;
          setInfo(result);
          setCompanyKey(result.companies.length === 1 ? result.companies[0].key : "");
        })
        .catch(() => {
          if (!cancelled) setInfo(null);
        });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalized]);

  const current = info?.handle === normalized ? info : null;
  const company = current?.companies.find((candidate) => candidate.key === companyKey) ?? null;
  const ready =
    !busy && company && requesterName.trim() && jobTitle.trim() && email.trim() && authorized;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !company) return;
    setBusy(true);
    setError(null);
    try {
      await startOrgClaim({
        data: { handle: normalized, companyKey: company.key, requesterName, jobTitle, email },
      });
      notify.success("Request started", { description: `A code is on its way to ${email.trim()}.` });
      onStarted();
    } catch (err) {
      setError(errorText(err, "Could not start the request. Try again."));
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 rounded-xl bg-well p-4"
      aria-label="Request a company name"
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={handleId}>Name</Label>
        <div className="relative">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground"
            aria-hidden
          >
            @
          </span>
          <Input
            id={handleId}
            value={handle}
            onChange={(event) => setHandle(event.target.value)}
            placeholder="yourcompany"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="bg-card pl-7"
            aria-describedby={`${handleId}-status`}
          />
        </div>
        <p id={`${handleId}-status`} className="text-sm text-muted-foreground" role="status">
          {!normalized
            ? "The protected name you represent, like @atmos-energy."
            : !current
              ? "Checking…"
              : current.companies.length === 0
                ? `@${normalized} isn't a protected name. Anyone can pick an unprotected name in the studio.`
                : current.companies.length === 1
                  ? `Reserved for ${sentenceEnd(current.companies[0].name)}`
                  : "Reserved for more than one company. Choose yours."}
        </p>
        {current && current.companies.length > 1 ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor={companyId}>Company</Label>
            <select
              id={companyId}
              value={companyKey}
              onChange={(event) => setCompanyKey(event.target.value)}
              className="h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
            >
              <option value="">Choose…</option>
              {current.companies.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={nameId}>Your name</Label>
          <Input
            id={nameId}
            value={requesterName}
            onChange={(event) => setRequesterName(event.target.value)}
            autoComplete="name"
            maxLength={100}
            className="bg-card"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={titleId}>Job title</Label>
          <Input
            id={titleId}
            value={jobTitle}
            onChange={(event) => setJobTitle(event.target.value)}
            autoComplete="organization-title"
            maxLength={100}
            className="bg-card"
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={emailId}>Work email</Label>
        <Input
          id={emailId}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@company.com"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="bg-card"
        />
        <p className="text-xs text-muted-foreground">
          At the company's own domain. You'll confirm it with a code, then add a DNS record on
          that domain.
        </p>
      </div>
      <label htmlFor={authorizedId} className="flex items-start gap-2.5 text-sm text-foreground">
        <input
          id={authorizedId}
          type="checkbox"
          checked={authorized}
          onChange={(event) => setAuthorized(event.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-foreground"
        />
        <span>
          I'm authorized to act for {sentenceEnd(company?.name ?? "this company")} Once we
          approve the request, the name costs {priceLabel}, invoiced to the work email.
        </span>
      </label>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button type="submit" size="sm" disabled={!ready}>
          {busy ? "Sending…" : "Send request"}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ClaimProgress({ state, onChange }: { state: OwnClaimState; onChange: () => Promise<void> }) {
  const claim = state.claim!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await onChange();
    } catch (err) {
      setError(errorText(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  if (claim.status === "granted") {
    return (
      <Step icon={<BadgeCheck className="size-4" aria-hidden />} title={`@${claim.handle} is yours`} done>
        Your pages show the Verified badge for {sentenceEnd(claim.companyName)}
      </Step>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-foreground">
        Requesting <span className="font-medium">@{claim.handle}</span> for{" "}
        <span className="font-medium">{sentenceEnd(claim.companyName)}</span>
      </p>

      <Step
        icon={<Mail className="size-4" aria-hidden />}
        title="1. Confirm your work email"
        done={claim.emailVerified}
      >
        {claim.emailVerified ? (
          `${claim.email} is confirmed.`
        ) : (
          <CodeForm
            sentTo={claim.email}
            busy={busy}
            onConfirm={(code) =>
              run(async () => {
                await confirmOrgClaimEmail({ data: { code } });
              }, "Could not confirm the code. Try again.")
            }
            onResend={() =>
              run(async () => {
                await resendOrgClaimCode();
                notify.success("New code sent", { description: `Check ${claim.email}.` });
              }, "Could not send a new code. Try again.")
            }
          />
        )}
      </Step>

      <Step
        icon={<Globe className="size-4" aria-hidden />}
        title="2. Prove the domain is the company's"
        done={claim.dnsVerified}
      >
        {claim.dnsVerified ? (
          "The DNS record is in place. You can remove it now."
        ) : (
          <div className="flex flex-col gap-3">
            <p>Ask whoever runs the company's DNS to add this TXT record, then check it here.</p>
            <CopyField label="Name" value={claim.dnsName} />
            <CopyField label="Value" value={claim.dnsValue} />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-fit"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const { verified } = await checkOrgClaimDns();
                  if (!verified) {
                    throw new Error(
                      "The record isn't there yet. DNS changes can take up to an hour to show.",
                    );
                  }
                }, "Could not check the record. Try again.")
              }
            >
              Check the record
            </Button>
          </div>
        )}
      </Step>

      <Step
        icon={<Building2 className="size-4" aria-hidden />}
        title="3. Review and payment"
        done={false}
      >
        {claim.status === "submitted"
          ? `Once both steps are done, we check the request with ${sentenceEnd(claim.companyName)} If it's approved, an invoice for ${state.priceLabel} goes to ${claim.email}.`
          : claim.status === "approved"
            ? `Approved. An invoice for ${state.priceLabel} is on its way to ${claim.email}. The name is yours once it's paid.`
            : `Paid, thank you. Before we hand over @${claim.handle}, make a recovery key and confirm a security email at the same domain in Security, below.`}
      </Step>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {claim.status !== "paid" ? (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="w-fit"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await withdrawOrgClaim();
              notify.success("Request withdrawn");
            }, "Could not withdraw the request. Try again.")
          }
        >
          Withdraw the request
        </Button>
      ) : null}
    </div>
  );
}

function Step({
  icon,
  title,
  done,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-well text-foreground">
        {done ? <Check className="size-4" aria-hidden /> : icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="text-sm font-medium text-foreground">
          {title}
          {done ? <span className="sr-only"> (done)</span> : null}
        </p>
        <div className="text-sm text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg bg-well py-1.5 pl-3 pr-1.5">
      <span className="shrink-0 text-xs font-medium uppercase tracking-mark text-muted-foreground">
        {label}
      </span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={value}>
        {value}
      </code>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={`Copy the ${label.toLowerCase()}`}
        onClick={() =>
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          })
        }
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

function CodeForm({
  sentTo,
  busy,
  onConfirm,
  onResend,
}: {
  sentTo: string;
  busy: boolean;
  onConfirm: (code: string) => Promise<void>;
  onResend: () => Promise<void>;
}) {
  const id = useId();
  const [code, setCode] = useState("");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void onConfirm(code);
      }}
      className="flex flex-col gap-2 pt-1"
      aria-label="Confirm your work email"
    >
      <Label htmlFor={id} className="text-foreground">
        Code <span className="font-normal text-muted-foreground">sent to {sentTo}</span>
      </Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="123456"
          maxLength={7}
          className="w-32 bg-card font-mono tracking-widest"
        />
        <Button type="submit" size="sm" disabled={busy || code.replace(/\D/g, "").length !== 6}>
          Confirm
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void onResend()}>
          Send a new code
        </Button>
      </div>
    </form>
  );
}
