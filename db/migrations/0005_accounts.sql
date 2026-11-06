-- v3: a library is the creator's account. It gets a unique public username
-- (never a credential: the passcode alone unlocks) and a session version, so
-- every device can be signed out at once and a replaced passcode takes effect.
-- Libraries made before this keep a null username until their owner claims one.
alter table libraries add column username text;
alter table libraries add column session_version integer not null default 1;
-- Keep in sync with src/lib/username.ts (reserved names are checked there).
alter table libraries add constraint libraries_username_shape
  check (username is null or username ~ '^[a-z][a-z0-9_]{2,19}$');
create unique index libraries_username_key on libraries (username);

-- Fixed-window rate limits shared by every function instance (an in-memory
-- counter resets per instance and on cold starts). window_start is epoch ms.
create table rate_limits (
  key text primary key,
  window_start bigint not null,
  count integer not null
);
