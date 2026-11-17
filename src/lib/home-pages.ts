/**
 * Home pages and permanent codes, the owner's side (plans/usernames.md §1,
 * plans/master-plan.md phase 3). Written against a bare SQL tag so tests run
 * it on PGLite. The public side (/@name, /h/<code>) is in public-creation.ts.
 *
 * - An account's Home page is one of its own Link Hubs; /@name shows it.
 * - Its Home code (/h/<code>) is what the Home page's QR code encodes. The code
 *   belongs to the account, never to the username, so a name changing hands
 *   can't redirect anyone's printed codes, and switching the Home page moves
 *   every printed code along with it.
 */
import type { SqlTag } from "./account-security.ts";

/** No look-alikes: never 0/o, 1/l/i, or u (read as v). Matches the codes table's check. */
export const CODE_ALPHABET = "abcdefghjkmnpqrstvwxyz23456789";
export const CODE_LENGTH = 8;
const CODE_SHAPE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

export function isCodeShape(value: unknown): value is string {
  return typeof value === "string" && CODE_SHAPE.test(value);
}

/** 8 characters from a 30-letter alphabet: about 39 bits, unguessable to scan for. */
export function generateCode(): string {
  let code = "";
  // Rejection sampling keeps every character equally likely (256 isn't a multiple of 30).
  const limit = 256 - (256 % CODE_ALPHABET.length);
  while (code.length < CODE_LENGTH) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const byte of bytes) {
      if (byte < limit && code.length < CODE_LENGTH)
        code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
    }
  }
  return code;
}

/** The account's Home code, made the first time it's needed. Never changes after. */
export async function ensureHomeCode(sql: SqlTag, libraryId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const existing = await sql<{ code: string }>`
      select code from codes where library_id = ${libraryId} and target = 'home'
    `;
    if (existing[0]) return existing[0].code;
    // `on conflict do nothing` covers a taken code (retried) and a Home code
    // another request made meanwhile (read back above on the next pass).
    const inserted = await sql<{ code: string }>`
      insert into codes (code, library_id, target) values (${generateCode()}, ${libraryId}, 'home')
      on conflict do nothing
      returning code
    `;
    if (inserted[0]) return inserted[0].code;
  }
  throw new Error("Could not make a code for your Home page. Try again.");
}

export type HomeSettings = { homeId: string | null; homeCode: string | null; indexable: boolean };

export async function homeSettings(sql: SqlTag, libraryId: string): Promise<HomeSettings> {
  const rows = await sql<{
    home_creation_id: string | null;
    home_indexable: boolean;
    code: string | null;
  }>`
    select l.home_creation_id, l.home_indexable, co.code
    from libraries l
    left join codes co on co.library_id = l.id and co.target = 'home'
    where l.id = ${libraryId}
  `;
  const row = rows[0];
  return {
    homeId: row?.home_creation_id ?? null,
    homeCode: row?.code ?? null,
    indexable: row?.home_indexable !== false,
  };
}

export type SetHomeResult = "set" | "cleared" | "not-found" | "not-links";

/**
 * Make one of the account's Link Hubs its Home page (or clear it with null).
 * Contact pages are refused: they hold phone numbers and emails, and stay on
 * unguessable addresses. Setting a Home page also makes the Home code.
 */
export async function setHomeCreation(
  sql: SqlTag,
  libraryId: string,
  creationId: string | null,
): Promise<SetHomeResult> {
  if (creationId === null) {
    await sql`update libraries set home_creation_id = null where id = ${libraryId}`;
    return "cleared";
  }
  const rows = await sql<{ kind: string }>`
    select kind from creations where id = ${creationId} and library_id = ${libraryId}
  `;
  if (!rows[0]) return "not-found";
  if (rows[0].kind !== "links") return "not-links";
  await sql`update libraries set home_creation_id = ${creationId} where id = ${libraryId}`;
  await ensureHomeCode(sql, libraryId);
  return "set";
}

export async function setHomeIndexable(
  sql: SqlTag,
  libraryId: string,
  indexable: boolean,
): Promise<void> {
  await sql`update libraries set home_indexable = ${indexable} where id = ${libraryId}`;
}

/** How long a Home page shows "@name has a new owner since …". */
export const NEW_OWNER_BANNER_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The date for the new-owner banner, or null: only when the name had someone
 * else before, and for 30 days after it changed hands.
 */
export function newOwnerSince(
  ownerSince: string | Date | null,
  hadPreviousOwner: boolean,
  now: Date,
): Date | null {
  if (!hadPreviousOwner || !ownerSince) return null;
  const since = new Date(ownerSince);
  if (Number.isNaN(since.getTime())) return null;
  return now.getTime() - since.getTime() < NEW_OWNER_BANNER_MS ? since : null;
}
