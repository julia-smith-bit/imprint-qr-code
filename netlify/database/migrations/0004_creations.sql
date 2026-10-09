-- v2: passcode libraries own creations (link pages and contact pages).
-- The v1 per-browser link_hubs table held only test data and is removed.
drop table if exists link_hubs;

-- A library is unlocked by a generated passcode; only its SHA-256 is stored.
create table if not exists libraries (
  id text primary key,
  code_hash text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists creations (
  id text primary key,
  library_id text not null references libraries(id) on delete cascade,
  kind text not null check (kind in ('links', 'contact')),
  title text not null default '',
  layout text not null default 'simple' check (layout in ('simple', 'visual')),
  data text not null,
  logo_image_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists creations_library_idx
  on creations (library_id, updated_at desc);

-- Logos and link covers, served from /i/<id>. Raster only (no SVG).
create table if not exists images (
  id text primary key,
  library_id text not null references libraries(id) on delete cascade,
  creation_id text references creations(id) on delete cascade,
  mime text not null
    check (mime in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  bytes bytea not null,
  created_at timestamptz not null default now()
);
create index if not exists images_creation_idx on images (creation_id);
create index if not exists images_library_idx on images (library_id);
