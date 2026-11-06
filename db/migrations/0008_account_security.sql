-- v6: account security (see plans/account-security.md).
--
-- Passcodes move to an HMAC under a server-only pepper (IMPRINT_PASSCODE_PEPPER),
-- so a leaked database alone can't be used to test guesses. A library keeps its
-- old SHA-256 `code_hash` until its owner next unlocks, which rewrites it as
-- `code_hmac` (only then is the plaintext available).
alter table libraries alter column code_hash drop not null;
alter table libraries add column code_hmac text;
create unique index libraries_code_hmac_key on libraries (code_hmac);
alter table libraries add constraint libraries_has_passcode
  check (code_hash is not null or code_hmac is not null);

-- Set for 72 hours after a recovery: high-value actions (changing the email,
-- and later name transfers and account deletion) wait until then.
alter table libraries add column value_frozen_until timestamptz;

-- One recovery key per library; only its peppered HMAC is stored. Using it
-- burns it and issues a new one.
create table recovery_keys (
  library_id text primary key references libraries(id) on delete cascade,
  key_hmac text not null unique,
  created_at timestamptz not null default now()
);

-- What happened to a library's security, shown to its owner (and emailed when
-- the owner added an address). Kinds for factors that don't exist yet
-- (passkeys) are allowed now, so adding them needs no constraint change.
create table security_events (
  id bigserial primary key,
  library_id text not null references libraries(id) on delete cascade,
  kind text not null check (kind in (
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
    'email_recovery_used'
  )),
  created_at timestamptz not null default now()
);
create index security_events_library_idx on security_events (library_id, created_at desc);

-- Short-lived, single-use secrets: email confirmation codes now, WebAuthn
-- challenges later. `challenge` holds a hash, never the secret itself.
create table auth_challenges (
  id text primary key,
  library_id text references libraries(id) on delete cascade,
  purpose text not null,
  challenge text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null
);
create index auth_challenges_library_idx on auth_challenges (library_id, purpose);
