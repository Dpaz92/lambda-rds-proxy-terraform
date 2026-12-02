import type pg from "pg";

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS items (
     id          BIGSERIAL PRIMARY KEY,
     name        TEXT        NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
     description TEXT,
     price_cents INTEGER     NOT NULL CHECK (price_cents >= 0),
     created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
   )`,
  `CREATE INDEX IF NOT EXISTS items_created_at_idx ON items (created_at DESC, id DESC)`,
];

let migrated = false;

/** Idempotent schema setup, run once per execution environment (cold start). */
export async function ensureSchema(pool: pg.Pool): Promise<void> {
  if (migrated) return;
  const client = await pool.connect();
  try {
    // Advisory lock so concurrent cold starts don't race on DDL.
    await client.query("SELECT pg_advisory_lock(424242)");
    try {
      for (const sql of MIGRATIONS) await client.query(sql);
      migrated = true;
    } finally {
      await client.query("SELECT pg_advisory_unlock(424242)");
    }
  } finally {
    client.release();
  }
}

export function resetMigrationFlag(): void {
  migrated = false;
}
