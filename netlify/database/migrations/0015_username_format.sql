-- v9: usernames may use hyphens and run to 30 characters. Hyphens and
-- underscores are decoration: username_key drops them and is unique, so
-- "john-doe", "john_doe" and "johndoe" can't belong to three people.
-- The stored shape is a little wider than what anyone may pick (2 characters,
-- a leading digit): that room is only reached by an admin granting a verified
-- company its name, such as "3m" (plans/protected-names.md). Keep in sync with
-- src/lib/username.ts. (0013 and 0014 are kept for billing and admin.)
alter table libraries drop constraint libraries_username_shape;
alter table libraries add constraint libraries_username_shape
  check (username is null or username ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'
    and length(username) between 2 and 30);
alter table libraries add column username_key text
  generated always as (replace(replace(username, '-', ''), '_', '')) stored;
create unique index libraries_username_key_unique on libraries (username_key);

-- Every change of a username's owner, append-only (plans/usernames.md §1).
-- library_id is cleared when an account is erased, so history no longer
-- identifies anyone. "renamed" covers an admin grant of a company's name.
create table username_events (
  id bigserial primary key,
  username text not null,
  library_id text references libraries(id) on delete set null,
  event text not null
    check (event in ('assigned', 'released', 'claimed', 'transferred', 'renamed')),
  detail text,
  created_at timestamptz not null default now()
);
create index username_events_username on username_events (username, created_at);
