import { useId, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { format } from "date-fns";
import { Check, X } from "lucide-react";
import { MissingPage, PublicPageShell } from "@/components/public-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminClaim } from "@/lib/org-claims";
import {
  adminClaimAction,
  getAdminClaims,
  type AdminClaimAction,
} from "@/lib/org-claims.functions";
import { notify } from "@/lib/toast";

/**
 * The admin console (plans/payments.md §7), company name requests for now
 * (plans/protected-names.md, phase C). Never linked; anyone who isn't on
 * IMPRINT_ADMIN_IDS sees the missing-page screen. Every action needs the
 * admin's passcode again.
 */
export const Route = createFileRoute("/admin")({
  loader: () => getAdminClaims(),
  staleTime: 0,
  head: () => ({
    meta: [{ title: "Admin · Identicuz" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

const OPEN = new Set(["submitted", "approved", "paid"]);

function AdminPage() {
  const claims = Route.useLoaderData();
  const passcodeId = useId();
  const [passcode, setPasscode] = useState("");

  if (!claims) {
    return (
      <PublicPageShell>
        <MissingPage what="page" />
      </PublicPageShell>
    );
  }

  return (
    <main className="page-shell mx-auto flex w-full max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-4xl leading-tight tracking-display text-foreground">
          Company names
        </h1>
        <p className="max-w-lg text-base text-muted-foreground">
          Approve once both proofs are in and you've confirmed the domain is the company's own
          (SEC filings, the official site). Grant once the invoice is paid.
        </p>
        <div className="flex max-w-xs flex-col gap-2">
          <Label htmlFor={passcodeId}>Your passcode, for every action</Label>
          <Input
            id={passcodeId}
            type="password"
            value={passcode}
            onChange={(event) => setPasscode(event.target.value)}
            autoComplete="current-password"
          />
        </div>
      </header>

      {claims.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {claims.map((claim) => (
            <ClaimCard key={claim.id} claim={claim} passcode={passcode} />
          ))}
        </ul>
      )}
    </main>
  );
}

function Proof({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={ok ? "flex items-center gap-1.5 text-foreground" : "flex items-center gap-1.5 text-destructive"}>
      {ok ? <Check className="size-4" aria-hidden /> : <X className="size-4" aria-hidden />}
      {children}
    </li>
  );
}

function ClaimCard({ claim, passcode }: { claim: AdminClaim; passcode: string }) {
  const router = useRouter();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(action: AdminClaimAction) {
    setBusy(true);
    setError(null);
    try {
      await adminClaimAction({ data: { claimId: claim.id, action, note, proof: { passcode } } });
      notify.success("Done");
      setNote("");
      await router.invalidate();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Could not do that.");
    } finally {
      setBusy(false);
    }
  }

  const actions: { action: AdminClaimAction; label: string; danger?: boolean }[] =
    claim.status === "submitted"
      ? [
          { action: "approve", label: "Approve" },
          { action: "reject", label: "Reject", danger: true },
        ]
      : claim.status === "approved"
        ? [
            { action: "paid", label: "Mark paid (note: invoice ref)" },
            { action: "reject", label: "Reject", danger: true },
          ]
        : claim.status === "paid"
          ? [
              { action: "grant", label: "Grant the name" },
              { action: "reject", label: "Reject (refund by hand)", danger: true },
            ]
          : claim.status === "granted"
            ? [{ action: "revoke", label: "Withdraw the name", danger: true }]
            : [];

  return (
    <li className="flex flex-col gap-4 rounded-2xl bg-card p-4 shadow-border sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-base font-medium text-foreground">
          @{claim.handle} · {claim.companyName}
        </p>
        <span
          className={
            OPEN.has(claim.status)
              ? "rounded-full bg-foreground px-2.5 py-0.5 text-xs font-medium text-background"
              : "rounded-full bg-well px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
          }
        >
          {claim.status}
        </span>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="text-muted-foreground">Requester</dt>
        <dd className="text-foreground">
          {claim.requesterName}, {claim.jobTitle}
        </dd>
        <dt className="text-muted-foreground">Work email</dt>
        <dd className="break-all text-foreground">{claim.email}</dd>
        <dt className="text-muted-foreground">Account</dt>
        <dd className="text-foreground">{claim.username ? `@${claim.username}` : "no username"}</dd>
        <dt className="text-muted-foreground">Requested</dt>
        <dd className="text-foreground">{format(new Date(claim.createdAt), "MMM d, yyyy HH:mm")}</dd>
        {claim.paymentRef ? (
          <>
            <dt className="text-muted-foreground">Payment</dt>
            <dd className="text-foreground">{claim.paymentRef}</dd>
          </>
        ) : null}
        {claim.reviewerNote ? (
          <>
            <dt className="text-muted-foreground">Note</dt>
            <dd className="text-foreground">{claim.reviewerNote}</dd>
          </>
        ) : null}
      </dl>
      <ul className="flex flex-col gap-1 text-sm">
        <Proof ok={claim.domainOnFile}>
          {claim.domainOnFile
            ? `${claim.domain} is on file for this company`
            : `${claim.domain} isn't on file: confirm it's the company's own`}
        </Proof>
        <Proof ok={claim.emailVerified}>Work email confirmed</Proof>
        <Proof ok={claim.dnsVerified}>DNS record found</Proof>
        <Proof ok={claim.ready.recoveryKey}>Account has a recovery key</Proof>
        <Proof ok={claim.ready.workEmail}>Security email at {claim.domain}</Proof>
        {claim.alsoReservedFor.length > 0 ? (
          <Proof ok={false}>Also reserved for {claim.alsoReservedFor.join(", ")}</Proof>
        ) : null}
      </ul>
      {actions.length > 0 ? (
        <div className="flex flex-col gap-3 border-t border-foreground/10 pt-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={noteId}>Note (shown to the requester; for "paid", the invoice ref)</Label>
            <Input id={noteId} value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {actions.map(({ action, label, danger }) => (
              <Button
                key={action}
                type="button"
                size="sm"
                variant={danger ? "outline" : "default"}
                className={danger ? "text-destructive hover:text-destructive" : undefined}
                disabled={busy || !passcode}
                onClick={() => void act(action)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      ) : null}
    </li>
  );
}
