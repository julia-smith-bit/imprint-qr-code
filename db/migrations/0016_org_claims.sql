-- v10: a company claims its protected name (plans/protected-names.md, phase C).
-- The requester proves a work email and a DNS record on the company's domain,
-- an admin reviews, the fee is paid, and the admin grants the name: the
-- account's username becomes the company's handle and it gets a badge.
create table org_claims (
  id text primary key,
  library_id text not null references libraries(id) on delete cascade,
  company_key text not null,
  company_name text not null,
  handle text not null,
  requester_name text not null,
  job_title text not null,
  -- The work email: encrypted for writing back (IMPRINT_EMAIL_KEY), plus its domain.
  email_enc text not null,
  email_domain text not null,
  email_verified_at timestamptz,
  dns_token text not null,
  dns_verified_at timestamptz,
  status text not null default 'submitted' check (status in (
    'submitted', 'approved', 'paid', 'granted', 'rejected', 'withdrawn', 'revoked'
  )),
  reviewer_note text,
  price_cents integer not null,
  payment_ref text,
  -- The username before the grant, given back if the grant is revoked.
  previous_username text,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  granted_at timestamptz
);
-- One open claim per account.
create unique index org_claims_open_per_library on org_claims (library_id)
  where status in ('submitted', 'approved', 'paid');
create index org_claims_status on org_claims (status, created_at);

-- Who did what to a claim, append-only. admin_id is the admin's library id.
create table org_claim_events (
  id bigserial primary key,
  claim_id text not null references org_claims(id) on delete cascade,
  actor text not null check (actor in ('requester', 'admin', 'system')),
  admin_id text,
  event text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index org_claim_events_claim on org_claim_events (claim_id, created_at);

-- An account that holds a company's name. The badge shows while revoked_at is null.
create table verified_orgs (
  library_id text primary key references libraries(id) on delete cascade,
  company_key text not null,
  company_name text not null,
  handle text not null,
  domain text not null,
  verified_at timestamptz not null default now(),
  revoked_at timestamptz
);

alter table security_events drop constraint security_events_kind_check;
alter table security_events add constraint security_events_kind_check check (kind in (
  'passcode_replaced',
  'all_devices_locked',
  'recovery_key_created',
  'recovery_key_used',
  'passkey_added',
  'passkey_removed',
  'email_added',
  'email_removed',
  'email_recovery_started',
  'email_recovery_cancelled',
  'email_recovery_used',
  'company_name_granted',
  'company_name_revoked'
));
