import type { PoolClient } from "pg";
import { getPool } from "@/lib/store";
import { newId } from "@/lib/tokens";

/**
 * Stockage de l'espace interne.
 *
 * Une ligne par fiche dans une table générique, plutôt que le document unique
 * de lib/store.ts : le chat et les factures grossissent sans fin, et réécrire
 * tout le document à chaque message ne tiendrait pas. Même base, même pool.
 */

export type Kind = "user" | "invite" | "session" | "contact" | "project" | "event" | "invoice" | "message";

export type Row = { id: string; createdAt: string; [key: string]: unknown };

/** Clé du verrou de numérotation des factures (distincte de celle de lib/store.ts). */
export const INVOICE_LOCK = 4_021_198;

let ready: Promise<void> | undefined;

// Plusieurs instructions dans une seule requête simple : Postgres les joue en
// une transaction implicite, donc sous le verrou et annulées ensemble en cas
// d'échec. Deux instances qui démarrent ensemble ne se marchent pas dessus.
const SCHEMA = `
  SELECT pg_advisory_xact_lock(4021199);
  CREATE TABLE IF NOT EXISTS crm_records (
    kind       text        NOT NULL,
    id         text        NOT NULL,
    data       jsonb       NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (kind, id)
  );
  CREATE INDEX IF NOT EXISTS crm_records_kind_created ON crm_records (kind, created_at DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS crm_users_email ON crm_records ((data->>'email')) WHERE kind = 'user';
`;

function ensureSchema(): Promise<void> {
  ready ??= getPool()
    .query(SCHEMA)
    .then(
      () => undefined,
      (err) => {
        ready = undefined;
        throw err;
      },
    );
  return ready;
}

export async function sql(text: string, values: unknown[] = []) {
  await ensureSchema();
  return getPool().query(text, values);
}

type DbRow = { id: string; data: Record<string, unknown>; created_at: Date };
const toRow = (r: DbRow): Row => ({ ...r.data, id: r.id, createdAt: r.created_at.toISOString() });

function serialize(d: Record<string, unknown>): string {
  const copy = { ...d };
  delete copy.id;
  delete copy.createdAt;
  return JSON.stringify(copy);
}

/** Les plus récentes d'abord. */
export async function list<T extends Row>(kind: Kind, limit = 2000): Promise<T[]> {
  const res = await sql(
    "SELECT id, data, created_at FROM crm_records WHERE kind = $1 ORDER BY created_at DESC LIMIT $2",
    [kind, limit],
  );
  return res.rows.map(toRow) as T[];
}

export async function get<T extends Row>(kind: Kind, id: string, client?: PoolClient): Promise<T | undefined> {
  const q = "SELECT id, data, created_at FROM crm_records WHERE kind = $1 AND id = $2";
  const res = client ? await client.query(q, [kind, id]) : await sql(q, [kind, id]);
  return res.rows[0] ? (toRow(res.rows[0]) as T) : undefined;
}

export async function findBy<T extends Row>(kind: Kind, field: string, value: string): Promise<T | undefined> {
  const res = await sql(
    "SELECT id, data, created_at FROM crm_records WHERE kind = $1 AND data->>$2 = $3 LIMIT 1",
    [kind, field, value],
  );
  return res.rows[0] ? (toRow(res.rows[0]) as T) : undefined;
}

export async function insert(kind: Kind, data: Record<string, unknown>, id = newId()): Promise<string> {
  await sql("INSERT INTO crm_records (kind, id, data) VALUES ($1, $2, $3)", [kind, id, serialize(data)]);
  return id;
}

/** Tout ou rien : une seule requête, donc pas de lot à moitié enregistré. */
export async function insertMany(kind: Kind, rows: Record<string, unknown>[]): Promise<void> {
  await sql("INSERT INTO crm_records (kind, id, data) SELECT $1, id, data::jsonb FROM unnest($2::text[], $3::text[]) AS t(id, data)", [
    kind,
    rows.map(() => newId()),
    rows.map(serialize),
  ]);
}

/**
 * Lecture, modification en place et réécriture sous verrou de ligne : deux
 * collègues qui cochent deux tâches du même projet ne s'écrasent pas.
 * `fn` reçoit le client de la transaction pour y joindre ses propres requêtes.
 * Renvoie ce que renvoie `fn`, ou undefined si la fiche n'existe pas.
 */
export async function update<T extends Row, R = void>(
  kind: Kind,
  id: string,
  fn: (d: T, client: PoolClient) => R | Promise<R>,
): Promise<R | undefined> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      "SELECT id, data, created_at FROM crm_records WHERE kind = $1 AND id = $2 FOR UPDATE",
      [kind, id],
    );
    if (!res.rows[0]) {
      await client.query("ROLLBACK");
      return undefined;
    }
    const d = toRow(res.rows[0]) as T;
    const out = await fn(d, client);
    await client.query("UPDATE crm_records SET data = $3 WHERE kind = $1 AND id = $2", [kind, id, serialize(d)]);
    await client.query("COMMIT");
    return out;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function remove(kind: Kind, id: string): Promise<void> {
  await sql("DELETE FROM crm_records WHERE kind = $1 AND id = $2", [kind, id]);
}

export async function removeWhere(kind: Kind, field: string, value: string): Promise<void> {
  await sql("DELETE FROM crm_records WHERE kind = $1 AND data->>$2 = $3", [kind, field, value]);
}

/** Sessions et invitations expirées. Dates ISO UTC : la comparaison de texte suffit. */
export async function purgeExpired(): Promise<void> {
  await sql(
    "DELETE FROM crm_records WHERE kind IN ('session', 'invite') AND data->>'expiresAt' < $1",
    [new Date().toISOString()],
  );
}
