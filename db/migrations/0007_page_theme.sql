-- v5: page themes. How a Link Hub or contact page looks: a preset id plus only
-- the settings that differ from it, as JSON (see src/lib/theme.ts, which
-- re-validates it on every read). '{}' is the Paper preset, Imprint's own
-- look, so every page made before themes keeps looking exactly as it did.
alter table creations add column theme text not null default '{}';
