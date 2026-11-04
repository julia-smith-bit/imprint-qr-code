-- v10: a third way to show links, the bento grid (Link Hubs and contact pages).
-- The constraint was declared inline in 0004, so Postgres named it
-- creations_layout_check. Keep in sync with PAGE_LAYOUTS in src/lib/creations.ts.
alter table creations drop constraint if exists creations_layout_check;
alter table creations add constraint creations_layout_check
  check (layout in ('simple', 'visual', 'bento'));
