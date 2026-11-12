-- v7: an optional, verified email per library, for security alerts and a
-- last-resort recovery (see plans/account-security.md, phase C).
--
-- The address is never stored in plain text: `email_enc` is AES-GCM under
-- IMPRINT_EMAIL_KEY (used only to send mail), and `email_hmac` is a peppered
-- HMAC used to check a typed address. Not unique: refusing an address another
-- library uses would tell a stranger that it's registered.
create table account_emails (
  library_id text primary key references libraries(id) on delete cascade,
  email_hmac text not null,
  email_enc text not null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

-- At most one email recovery in flight per library. The emailed link must be
-- opened before `expires_at`; opening it sets `ready_at` 72 hours out, and
-- unlocking with the passcode in the meantime cancels it.
create table email_recoveries (
  library_id text primary key references libraries(id) on delete cascade,
  token_hmac text not null unique,
  requested_at timestamptz not null,
  ready_at timestamptz,
  expires_at timestamptz not null
);
