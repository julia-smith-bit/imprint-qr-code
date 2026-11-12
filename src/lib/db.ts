import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

/**
 * Minimal shared SQL surface, Both the
 * tagged-template and `.query()` forms resolve to an array of row objects:
 *
 *   const sql = await getSql();
 *   const rows = await sql`select * from todos where id = ${id}`; // parameterized
 *   const rows2 = await sql.query("select * from todos where id = $1", [id]);
 */
export interface Sql {
  <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]>;
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<T[]>;
}

// Postgres sends every value as text plus a type OID, and the JS value is the
// driver's choice. Keep results JSON-safe:
//   int8/bigint (incl. count(*)) -> number (past 2^53 loses precision: cast
//                                   `::text` if you ever need huge integers)
//   date                         -> 'YYYY-MM-DD' string
//   interval                     -> Postgres interval text
// numeric already comes back as a string.
const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_INTERVAL = 1186;
const identity = (v: string) => v;
pg.types.setTypeParser(OID_INT8, Number);
pg.types.setTypeParser(OID_DATE, identity);
pg.types.setTypeParser(OID_INTERVAL, identity);

type Run = <T>(text: string, params: unknown[]) => Promise<T[]>;

/** Wrap a query runner in the tagged-template + `.query()` `Sql` surface. */
function toSql(run: Run): Sql {
  const sql = (async <T = Record<string, unknown>>(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<T[]> => {
    // Rebuild with $1, $2, … placeholders so values stay parameterized.
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run<T>(text, values);
  }) as unknown as Sql;
  sql.query = <T = Record<string, unknown>>(text: string, params: unknown[] = []) =>
    run<T>(text, params);
  return sql;
}

/**
 * Workers can't share a socket between requests, so there is no pool here:
 * Hyperdrive does the pooling, and connecting to it is cheap. Each request gets
 * one connection, opened on its first query and closed when its response is
 * ready (src/server.ts).
 */
type Scope = {
  client: Promise<pg.Client> | null;
  inFlight: Set<Promise<unknown>>;
  closed: boolean;
};

const scopes = new AsyncLocalStorage<Scope>();

async function openClient(): Promise<pg.Client> {
  const { env } = await import("cloudflare:workers");
  const client = new pg.Client({ connectionString: env.HYPERDRIVE.connectionString });
  // Without a listener, a dropped connection would throw outside any request.
  client.on("error", (error) => console.error("[db] connection error", error));
  await client.connect();
  return client;
}

async function closeClient(client: pg.Client): Promise<void> {
  await client.end().catch(() => undefined);
}

const run: Run = async <T>(text: string, params: unknown[]): Promise<T[]> => {
  const scope = scopes.getStore();
  // Outside a request, or from a response still streaming after its scope
  // closed: a connection just for this query.
  if (!scope || scope.closed) {
    const client = await openClient();
    try {
      return (await client.query(text, params)).rows as T[];
    } finally {
      await closeClient(client);
    }
  }
  scope.client ??= openClient().catch((error) => {
    scope.client = null; // don't remember a failed connection
    throw error;
  });
  const query = scope.client.then(async (client) => (await client.query(text, params)).rows as T[]);
  scope.inFlight.add(query);
  void query
    .catch(() => undefined)
    .finally(() => scope.inFlight.delete(query));
  return query;
};

const sql = toSql(run);

/**
 * Run `fn` with one database connection for everything it queries. The
 * connection closes after `fn` returns, handed to `waitUntil` so the response
 * doesn't wait for it.
 */
export async function withDbScope<T>(
  fn: () => Promise<T>,
  waitUntil: (done: Promise<unknown>) => void,
): Promise<T> {
  const scope: Scope = { client: null, inFlight: new Set(), closed: false };
  try {
    return await scopes.run(scope, fn);
  } finally {
    scope.closed = true;
    if (scope.client) {
      const client = scope.client;
      waitUntil(
        Promise.allSettled([...scope.inFlight])
          .then(async () => closeClient(await client))
          .catch(() => undefined),
      );
    }
  }
}

/**
 * The **server-only** SQL client. Schema comes from `db/migrations/*.sql`,
 * applied by `npm run db:migrate` before a deploy: define tables there, never
 * inline in server functions.
 */
export async function getSql(): Promise<Sql> {
  return sql;
}

/**
 * Run `fn` in one transaction: every statement through `tx` commits together
 * or not at all. On its own connection, so other queries in the same request
 * can't land inside it.
 */
export async function withTransaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T> {
  const client = await openClient();
  try {
    await client.query("begin");
    const result = await fn(
      toSql(async <R>(text: string, params: unknown[]) => {
        const res = await client.query(text, params);
        return res.rows as R[];
      }),
    );
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await closeClient(client);
  }
}

/** The unused sign-in scaffold (src/lib/auth/server.ts) still imports these. */
export function getPglite(): never {
  throw new Error("There is no embedded database on Workers.");
}
export async function ensureDbReady(): Promise<void> {}
