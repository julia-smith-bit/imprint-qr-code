-- Public link pages opened by a QR code. No accounts: the edit token hash
-- is the only write credential, and it never leaves the creator's browser.
create table if not exists link_hubs (
  id text primary key,
  token_hash text not null,
  title text not null default '',
  links text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
