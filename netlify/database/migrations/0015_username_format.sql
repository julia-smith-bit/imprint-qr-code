-- v9: usernames may use hyphens and run to 30 characters. Hyphens and
-- underscores are decoration: username_key drops them and is unique, so
-- "john-doe", "john_doe" and "johndoe" can't belong to three people.
-- The stored shape is a little wider than what anyone may pick (2 characters,
-- a leading digit): that room is only reached by an admin granting a verified
-- company its name, such as "3m" (plans/protected-names.md). Keep in sync with
-- src/lib/username.ts. (0013 and 0014 are kept for billing and admin.)
alter table libraries drop constraint libraries_username_shape;

-- Every change of a username's owner, append-only (plans/usernames.md §1).
-- library_id is cleared when an account is erased, so history no longer
-- identifies anyone. "renamed" covers an admin grant of a company's name.
-- Made first: the clean-up below records every name it changes.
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

-- Names made under 0005's shape that the new one refuses, before the new
-- check and the unique key go on (either would stop this migration):
-- - "abc_" and "a__b": runs of underscores become one, trailing ones go;
-- - "john_doe" beside "johndoe": one name now, so the oldest account (or the
--   one whose name needed no change) keeps it and the others get a short
--   suffix from their id ("johndoe_k3x9q2"), as does a name left too short.
with names as (
  select id, created_at, username as old,
    regexp_replace(regexp_replace(username, '_{2,}', '_', 'g'), '_+$', '') as clean
  from libraries
  where username is not null
), ranked as (
  select *, row_number() over (
    partition by replace(replace(clean, '-', ''), '_', '')
    order by (old = clean) desc, created_at, id
  ) as place
  from names
), renamed as (
  select id, old,
    case when place = 1 and length(clean) >= 2 then clean
      else clean || '_' || substr(id, 1, 6) end as new
  from ranked
  where place > 1 or old <> clean or length(clean) < 2
), applied as (
  update libraries l set username = r.new
  from renamed r
  where l.id = r.id
  returning l.id, l.username, r.old
)
insert into username_events (username, library_id, event, detail)
select username, id, 'renamed', 'new username format, was @' || old from applied;

alter table libraries add constraint libraries_username_shape
  check (username is null or username ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'
    and length(username) between 2 and 30);
alter table libraries add column username_key text
  generated always as (replace(replace(username, '-', ''), '_', '')) stored;
create unique index libraries_username_key_unique on libraries (username_key);
