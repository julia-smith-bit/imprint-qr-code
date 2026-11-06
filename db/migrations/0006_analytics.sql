-- v4: anonymous page analytics. One row per page view, link click or contact
-- action. No cookies and no IPs: `visitor` is a hash under a key that changes
-- every UTC day, so the same person can't be linked across days. A page's
-- events go with it (on delete cascade).
create table page_events (
  id bigserial primary key,
  creation_id text not null references creations(id) on delete cascade,
  type text not null check (type in ('view', 'click', 'action')),
  -- 'qr' only when the visit came from an Imprint QR (?s=q); everything else,
  -- including codes printed before the marker existed, is 'link'.
  source text not null check (source in ('qr', 'link')),
  -- click: the link's address and label when it was tapped (resolved on the
  -- server from the page itself). action: call | email | website | save.
  target_url text,
  target_label text,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  visitor text not null,
  country text,
  region text,
  city text,
  device text,
  os text,
  browser text,
  created_at timestamptz not null default now()
);
create index page_events_creation_time_idx on page_events (creation_id, created_at);

-- When counting started for each page. Pages that already exist get the
-- moment this migration runs (now() is evaluated once, for every existing
-- row); pages created later get their own creation time. So a page's stats
-- are complete from tracked_since on, and a page whose tracked_since is
-- after its created_at may have QR codes printed without the ?s=q marker.
alter table creations add column tracked_since timestamptz not null default now();
