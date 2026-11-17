/**
 * Every public read of an account's content, in one place (plans/master-plan.md
 * ground rule 5). Each query joins the `library_access` view, so a page is only
 * served while its account is live, and a new reason for it to go offline is a
 * change to the view alone. Written against a bare SQL tag so tests run them on
 * PGLite.
 *
 * publicCreationRow is the row behind a public page (/l/$id, /c/$id), read in
 * one query with the company its owner is verified as (plans/protected-names.md):
 * public pages are what every QR scan opens, so the badge mustn't cost a second
 * round trip.
 */
import type { SqlTag } from "./account-security.ts";
import type { CreationKind } from "./creations.ts";

export type PublicCreationRow = {
  id: string;
  library_id: string;
  kind: CreationKind;
  title: string;
  layout: string;
  data: string;
  logo_image_id: string | null;
  theme: string;
  updated_at: string | Date;
  /** The verified company's name while the owner holds one, else null. */
  verified_org: string | null;
  /** The owner's username when this page is their Home page (/@name), else null. */
  home_of: string | null;
  /** Whether the owner lets search engines index their Home page. */
  home_indexable: boolean;
};

export async function publicCreationRow(
  sql: SqlTag,
  id: string,
): Promise<PublicCreationRow | null> {
  const rows = await sql<PublicCreationRow>`
    select c.id, c.library_id, c.kind, c.title, c.layout, c.data, c.logo_image_id, c.theme,
      c.updated_at, v.company_name as verified_org,
      case when l.home_creation_id = c.id then l.username end as home_of, l.home_indexable
    from creations c
    join library_access a on a.library_id = c.library_id and a.live
    join libraries l on l.id = c.library_id
    left join verified_orgs v on v.library_id = c.library_id and v.revoked_at is null
    where c.id = ${id}
  `;
  return rows[0] ?? null;
}

/**
 * Why /@name or /h/<code> has no page to show:
 * - unknown: no such name or code (or a name held back that never had a page)
 * - no-home: the account is live but hasn't picked a Home page
 * - unavailable: the account is suspended or being deleted, or its name is
 *   held after an erase
 * - gone: a permanent code whose account was erased; it says so forever
 */
export type HomeMissing = "unknown" | "no-home" | "unavailable" | "gone";

export type HomeRow = PublicCreationRow & {
  /** The owner's username today (a code's account may have none). */
  username: string | null;
  /** When the current owner got the name, for the new-owner banner. */
  owner_since: string | Date | null;
  had_previous_owner: boolean;
};

export type HomeLookup = { found: true; row: HomeRow } | { found: false; reason: HomeMissing };

type HomeQueryRow = Omit<HomeRow, "id" | "kind"> & {
  id: string | null;
  kind: CreationKind | null;
  owner_id: string | null;
  live: boolean | null;
};

function homeResult(row: HomeQueryRow | undefined): HomeLookup | null {
  if (!row) return null;
  if (!row.owner_id) return { found: false, reason: "gone" };
  if (!row.live) return { found: false, reason: "unavailable" };
  // The Home page is a Link Hub (a trigger enforces it); anything else is no page.
  if (!row.id || row.kind !== "links") return { found: false, reason: "no-home" };
  return { found: true, row: { ...row, id: row.id, kind: row.kind } };
}

/**
 * The Home page behind /@name, looked up by username key (separators dropped),
 * through library_access. `key` must already have passed the stored shape.
 */
export async function homeByUsername(sql: SqlTag, key: string): Promise<HomeLookup> {
  const rows = await sql<HomeQueryRow>`
    select l.id as owner_id, a.live, l.username, l.home_indexable,
      u.owner_since, coalesce(u.had_previous_owner, false) as had_previous_owner,
      c.id, c.library_id, c.kind, c.title, c.layout, c.data, c.logo_image_id, c.theme,
      c.updated_at, v.company_name as verified_org, l.username as home_of
    from libraries l
    join library_access a on a.library_id = l.id
    left join usernames u on u.library_id = l.id
    left join creations c on c.id = l.home_creation_id and c.library_id = l.id
    left join verified_orgs v on v.library_id = l.id and v.revoked_at is null
    where l.username_key = ${key}
  `;
  const found = homeResult(rows[0]);
  if (found) return found;
  // Nobody has it. A name held after an erase is "no longer available".
  const held = await sql<{ status: string }>`
    select status from usernames where key = ${key} and status = 'held' and reason = 'deleted'
  `;
  return { found: false, reason: held.length > 0 ? "unavailable" : "unknown" };
}

/**
 * The page behind a permanent code (/h/<code>): the account's current Home page
 * for a Home code. An erased account's code keeps its row with no owner, and
 * reads as "gone" forever. `code` must already have passed the code shape.
 */
export async function homeByCode(sql: SqlTag, code: string): Promise<HomeLookup> {
  const rows = await sql<HomeQueryRow>`
    select l.id as owner_id, a.live, l.username, l.home_indexable,
      u.owner_since, coalesce(u.had_previous_owner, false) as had_previous_owner,
      c.id, c.library_id, c.kind, c.title, c.layout, c.data, c.logo_image_id, c.theme,
      c.updated_at, v.company_name as verified_org, l.username as home_of
    from codes co
    left join libraries l on l.id = co.library_id
    left join library_access a on a.library_id = l.id
    left join usernames u on u.library_id = l.id
    left join creations c on c.library_id = l.id
      and c.id = case when co.target = 'home' then l.home_creation_id else co.creation_id end
    left join verified_orgs v on v.library_id = l.id and v.revoked_at is null
    where co.code = ${code}
  `;
  return homeResult(rows[0]) ?? { found: false, reason: "unknown" };
}

/** A contact page's data for its vCard download, while its account is live. */
export async function publicContactData(sql: SqlTag, id: string): Promise<string | null> {
  const rows = await sql<{ data: string }>`
    select c.data
    from creations c
    join library_access a on a.library_id = c.library_id and a.live
    where c.id = ${id} and c.kind = 'contact'
  `;
  return rows[0]?.data ?? null;
}

/** The page an analytics beacon is about, while its account is live. */
export async function publicEventPage(
  sql: SqlTag,
  id: string,
): Promise<{ library_id: string; kind: string; data: string } | null> {
  const rows = await sql<{ library_id: string; kind: string; data: string }>`
    select c.library_id, c.kind, c.data
    from creations c
    join library_access a on a.library_id = c.library_id and a.live
    where c.id = ${id}
  `;
  return rows[0] ?? null;
}

/**
 * Whether `/i/<id>` may serve an image. Refused only for deleting and suspended
 * accounts (servesImages in account-access.ts): a lapsed or unpaid owner still
 * sees their own images in the studio, and the pages around them are offline.
 * `creationId` narrows it to one page's image (the vCard photo).
 */
export async function servableImage(
  sql: SqlTag,
  id: string,
  creationId?: string,
): Promise<boolean> {
  const rows = await sql<{ id: string }>`
    select i.id
    from images i
    join library_access a on a.library_id = i.library_id
    where i.id = ${id}
      and a.state not in ('deleting', 'suspended')
      and (${creationId ?? null}::text is null or i.creation_id = ${creationId ?? null})
  `;
  return rows.length > 0;
}
