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
};

export async function publicCreationRow(
  sql: SqlTag,
  id: string,
): Promise<PublicCreationRow | null> {
  const rows = await sql<PublicCreationRow>`
    select c.id, c.library_id, c.kind, c.title, c.layout, c.data, c.logo_image_id, c.theme,
      c.updated_at, v.company_name as verified_org
    from creations c
    join library_access a on a.library_id = c.library_id and a.live
    left join verified_orgs v on v.library_id = c.library_id and v.revoked_at is null
    where c.id = ${id}
  `;
  return rows[0] ?? null;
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
