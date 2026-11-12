-- Image bytes move to Cloudflare R2, under img/<id> (plans/master-plan.md D18).
-- The row stays: it's what says an image exists and who owns it. Every new row
-- is stored_in = 'r2' with no bytes; a later _contract_ migration drops the column.
alter table images alter column bytes drop not null;

alter table images add column if not exists size_bytes integer;
alter table images add column if not exists sha256 text;
alter table images add column if not exists stored_in text not null default 'db'
  check (stored_in in ('db', 'r2'));

alter table images add constraint images_bytes_where_stored
  check (stored_in = 'r2' or bytes is not null);
