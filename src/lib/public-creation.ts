/**
 * The row behind a public page (/l/$id, /c/$id), read in one query with the
 * company its owner is verified as (plans/protected-names.md): public pages
 * are what every QR scan opens, so the badge mustn't cost a second round trip.
 * Written against a bare SQL tag so tests run it on PGLite.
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
    left join verified_orgs v on v.library_id = c.library_id and v.revoked_at is null
    where c.id = ${id}
  `;
  return rows[0] ?? null;
}
