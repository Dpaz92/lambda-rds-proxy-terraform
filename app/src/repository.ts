import type pg from "pg";
import type { NewItem } from "./validation.js";

export interface Item {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  createdAt: string;
}

interface Row {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  created_at: Date;
}

const toItem = (r: Row): Item => ({
  id: Number(r.id),
  name: r.name,
  description: r.description,
  priceCents: r.price_cents,
  createdAt: r.created_at.toISOString(),
});

export async function createItem(pool: pg.Pool, item: NewItem): Promise<Item> {
  const { rows } = await pool.query<Row>(
    `INSERT INTO items (name, description, price_cents) VALUES ($1, $2, $3) RETURNING *`,
    [item.name, item.description, item.priceCents],
  );
  return toItem(rows[0]);
}

export async function getItem(pool: pg.Pool, id: number): Promise<Item | null> {
  const { rows } = await pool.query<Row>(`SELECT * FROM items WHERE id = $1`, [id]);
  return rows[0] ? toItem(rows[0]) : null;
}

/** Keyset pagination: stable and index-friendly, unlike OFFSET. */
export async function listItems(
  pool: pg.Pool,
  limit: number,
  cursor?: number,
): Promise<{ items: Item[]; nextCursor: number | null }> {
  const { rows } = await pool.query<Row>(
    `SELECT * FROM items
      WHERE ($1::bigint IS NULL OR id < $1)
      ORDER BY id DESC
      LIMIT $2`,
    [cursor ?? null, limit + 1],
  );
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(toItem);
  return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
}
