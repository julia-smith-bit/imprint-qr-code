-- Optional profile for a link page: a short bio and a small raster logo
-- stored as a data URL (PNG/JPEG/WebP only, validated before write and read).
alter table link_hubs add column if not exists bio text not null default '';
alter table link_hubs add column if not exists logo text;
