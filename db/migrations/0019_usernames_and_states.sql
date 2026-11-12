-- v12: the username registry and account states (plans/master-plan.md phase 3,
-- database half; plans/TASKS.md session 3). Additive only: the running version
-- keeps working on this schema until the deploy replaces it.

-- ---------- account states

-- erase_after: deletion requested; the hourly job erases after this moment.
-- suspended_at: an admin took the account's pages offline (login still works).
-- last_active_at: the last unlock or save, for expiring accounts nobody uses.
-- home_creation_id: the Link Hub /@name and the account's /h/<code> open.
-- home_indexable: whether search engines may index that Home page.
alter table libraries add column erase_after timestamptz;
alter table libraries add column suspended_at timestamptz;
alter table libraries add column suspended_reason text;
alter table libraries add column last_active_at timestamptz not null default now();
alter table libraries add column home_creation_id text references creations(id) on delete set null;
alter table libraries add column home_indexable boolean not null default true;

-- The Home page must be one of the account's own Link Hubs. A trigger rather
-- than a composite foreign key, so it works on every Postgres version.
create function libraries_check_home() returns trigger language plpgsql as $$
begin
  if new.home_creation_id is not null and not exists (
    select 1 from creations c
    where c.id = new.home_creation_id and c.library_id = new.id and c.kind = 'links'
  ) then
    raise exception 'the Home page must be one of this account''s Link Hubs'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger libraries_check_home
  before insert or update of home_creation_id on libraries
  for each row execute function libraries_check_home();

-- The one live check (ground rule 5). Every public read joins this view, and
-- nothing else decides whether an account's pages are public. Version 1 knows
-- three states; the billing migration replaces it (create or replace view) with
-- the same columns in the same order. States are checked top to bottom.
create view library_access as
select library_id, state, state in ('active', 'grace') as live
from (
  select id as library_id,
    case
      when erase_after is not null then 'deleting'
      when suspended_at is not null then 'suspended'
      else 'active'
    end as state
  from libraries
) s;

-- ---------- the username registry

-- One row per name ever used or held back, keyed like libraries.username_key
-- (separators dropped), so a held "john-doe" also blocks "john_doe".
-- - owned: library_id has it.
-- - held: nobody may take it (D5: held names stay held). previous_library_id is
--   the account that let it go by a rename (a company-name grant or its
--   withdrawal), which may take it back; after an erase it's null, so nobody can.
-- - reserved: kept back by us (brand, trademark, later a price).
-- - available: free to claim.
-- Any status added later is unclaimable until username_claimable says otherwise.
create table usernames (
  key text primary key check (key ~ '^[a-z0-9]{2,30}$'),
  username text not null
    check (username ~ '^[a-z0-9]+([-_][a-z0-9]+)*$' and length(username) between 2 and 30),
  library_id text unique references libraries(id) on delete set null,
  previous_library_id text references libraries(id) on delete set null,
  status text not null check (status in ('owned', 'held', 'reserved', 'available')),
  owner_since timestamptz,
  had_previous_owner boolean not null default false,
  available_at timestamptz,
  reason text,
  updated_at timestamptz not null default now(),
  -- An owned name always has its owner. So an account can't be deleted while
  -- it still owns a name: the erase step releases the name first.
  constraint usernames_owned_has_owner check ((status = 'owned') = (library_id is not null))
);

-- The claim rule, written as a whitelist: free when there's no row, when it's
-- available, when this account already owns it, or when this account let it go
-- by a rename. Everything else (held after an erase, reserved, any new status)
-- is refused.
create function username_claimable(p_key text, p_library_id text) returns boolean
language sql stable as $$
  select not exists (select 1 from usernames where key = p_key)
    or exists (
      select 1 from usernames u
      where u.key = p_key and (
        u.status = 'available'
        or (u.status = 'owned' and u.library_id = p_library_id)
        or (u.status = 'held' and u.previous_library_id = p_library_id)
      )
    );
$$;

-- libraries.username is what the app writes (sign-up, claiming a name, company
-- grants and withdrawals). This keeps the registry in step on every path, and
-- refuses a name the registry doesn't allow, in the same transaction. It runs
-- after the row is written, so the registry's foreign key sees the account.
create function libraries_sync_username() returns trigger language plpgsql as $$
declare
  old_key text;
  new_key text;
begin
  if tg_op = 'UPDATE' and new.username is not distinct from old.username then
    return null;
  end if;
  -- A rename lets the old name go: held, and only this account may take it back.
  if tg_op = 'UPDATE' and old.username is not null then
    old_key := replace(replace(old.username, '-', ''), '_', '');
    update usernames set status = 'held', library_id = null, previous_library_id = old.id,
      available_at = now() + interval '90 days', reason = 'renamed', updated_at = now()
    where key = old_key and library_id = old.id;
  end if;
  if new.username is not null then
    new_key := replace(replace(new.username, '-', ''), '_', '');
    if not username_claimable(new_key, new.id) then
      raise exception 'the username % is not available', new.username
        using errcode = 'unique_violation';
    end if;
    insert into usernames as u (key, username, library_id, status, owner_since, updated_at)
    values (new_key, new.username, new.id, 'owned', now(), now())
    on conflict (key) do update set
      username = excluded.username,
      library_id = excluded.library_id,
      status = 'owned',
      -- Taking back a name it let go keeps the account's original date.
      owner_since = case when u.previous_library_id = excluded.library_id
        then coalesce(u.owner_since, excluded.owner_since) else excluded.owner_since end,
      had_previous_owner = u.had_previous_owner
        or (u.previous_library_id is not null and u.previous_library_id <> excluded.library_id),
      previous_library_id = null,
      available_at = null,
      reason = null,
      updated_at = now();
  end if;
  return null;
end;
$$;
create trigger libraries_sync_username
  after insert or update of username on libraries
  for each row execute function libraries_sync_username();

-- Every name in use today, as owned since its account was made.
insert into usernames (key, username, library_id, status, owner_since)
select username_key, username, id, 'owned', created_at
from libraries
where username is not null;

-- Brand names and their look-alikes, and the app's former names, held back.
-- A name someone already owns stays theirs (on conflict do nothing).
insert into usernames (key, username, status, reason)
values
  ('identicuz', 'identicuz', 'reserved', 'brand'),
  ('identicus', 'identicus', 'reserved', 'brand'),
  ('identikuz', 'identikuz', 'reserved', 'brand'),
  ('identicuzz', 'identicuzz', 'reserved', 'brand'),
  ('identicuzofficial', 'identicuzofficial', 'reserved', 'brand'),
  ('imprint', 'imprint', 'reserved', 'former name'),
  ('lyynki', 'lyynki', 'reserved', 'former name'),
  ('gnarkly', 'gnarkly', 'reserved', 'former name')
on conflict (key) do nothing;

-- Ownership history: "reclaimed" is an admin taking a name back (trademark,
-- impersonation). One "assigned" event per name in use today.
alter table username_events drop constraint if exists username_events_event_check;
alter table username_events add constraint username_events_event_check
  check (event in ('assigned', 'released', 'claimed', 'transferred', 'renamed', 'reclaimed'));
insert into username_events (username, library_id, event, detail, created_at)
select username, id, 'assigned', 'recorded by migration 0019', created_at
from libraries
where username is not null;

-- ---------- permanent codes

-- What a QR code encodes for a Home page (/h/<code>): it never depends on the
-- username, so a name changing hands can't redirect printed codes. A code is
-- never deleted and never reused; an erased account's codes keep their row
-- with no owner and show "no longer exists" forever.
create table codes (
  code text primary key check (code ~ '^[abcdefghjkmnpqrstvwxyz23456789]{8}$'),
  library_id text references libraries(id) on delete set null,
  target text not null check (target in ('home', 'page')),
  creation_id text references creations(id) on delete set null,
  created_at timestamptz not null default now()
);
-- One Home code per account.
create unique index codes_one_home_per_library on codes (library_id)
  where target = 'home' and library_id is not null;
create index codes_creation on codes (creation_id) where creation_id is not null;

create function codes_never_deleted() returns trigger language plpgsql as $$
begin
  raise exception 'codes are never deleted' using errcode = 'restrict_violation';
end;
$$;
create trigger codes_never_deleted
  before delete on codes
  for each row execute function codes_never_deleted();

-- ---------- reports and the admin log

-- "Report" on a public page. No reporter identity is stored; the form is
-- rate-limited by hashed IP instead.
create table reports (
  id bigserial primary key,
  creation_id text references creations(id) on delete set null,
  library_id text references libraries(id) on delete set null,
  reason text not null
    check (reason in ('phishing', 'scam', 'impersonation', 'hate', 'sexual', 'illegal', 'other')),
  details text check (details is null or length(details) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text
);
create index reports_open on reports (created_at) where resolved_at is null;
create index reports_library on reports (library_id, created_at);

-- Every admin action, append-only. admin_id is the admin's library id
-- (IMPRINT_ADMIN_IDS, never a database column).
create table admin_actions (
  id bigserial primary key,
  admin_id text not null,
  library_id text references libraries(id) on delete set null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);
create index admin_actions_library on admin_actions (library_id, created_at);

-- Nothing may change or remove a row, except the foreign key clearing
-- library_id when the account is erased (without that, erasing would fail).
-- The foreign key's action runs inside the delete's own trigger, so it's the
-- only update that arrives nested (pg_trigger_depth() > 1); a plain UPDATE
-- clearing library_id by hand is refused like any other change.
create function admin_actions_append_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1
    and old.library_id is not null and new.library_id is null
    and new.id = old.id and new.admin_id = old.admin_id and new.action = old.action
    and new.reason is not distinct from old.reason and new.created_at = old.created_at
  then
    return new;
  end if;
  raise exception 'admin_actions is append-only' using errcode = 'restrict_violation';
end;
$$;
create trigger admin_actions_append_only
  before update or delete on admin_actions
  for each row execute function admin_actions_append_only();

-- ---------- security events and analytics

-- Every kind foreseen through username monetization and the AI plans, so later
-- phases need no constraint change.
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
  'company_name_revoked',
  'deletion_requested',
  'deletion_cancelled',
  'account_suspended',
  'account_unsuspended',
  'support_recovery_started',
  'support_action',
  'subscription_started',
  'subscription_ended',
  'username_reclaimed',
  'username_transfer_started',
  'username_transfer_cancelled',
  'username_transferred',
  'ai_connected',
  'ai_disconnected',
  'ai_published',
  'ai_key_added',
  'ai_key_removed',
  'assistant_enabled',
  'assistant_paused'
));

-- How a visit arrived: a page's own link, /@name, or a permanent code.
-- Null for everything recorded before this.
alter table page_events add column entry text check (entry in ('page', 'username', 'code'));

-- Rate-limit keys used to hold raw IPs; they're hashed now (session 1).
delete from rate_limits;
