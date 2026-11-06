-- v8: saving is manual now, so two tabs (or two devices) can hold the same
-- page with different edits. Every save bumps `revision`; a save that names
-- the revision it started from is refused if the page moved on since, instead
-- of quietly overwriting the other edits. (0010 and 0011 are kept for the
-- billing work in plans/payments.md.)
alter table creations add column if not exists revision integer not null default 0;
