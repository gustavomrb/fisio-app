import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

type GlobalDbState = {
  pool?: Pool;
  db?: Database;
  url?: string;
};

const globalForDb = globalThis as unknown as {
  __fisioDbState?: GlobalDbState;
};

function getConnectionString(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL não configurada. Defina DATABASE_URL no ambiente ou em .env.local.",
    );
  }
  return url;
}

export function getPool(): Pool {
  const url = getConnectionString();
  const state = globalForDb.__fisioDbState;

  if (state?.pool && state.url === url) {
    return state.pool;
  }

  const pool = new Pool({ connectionString: url });
  globalForDb.__fisioDbState = {
    pool,
    db: drizzle(pool, { schema }),
    url,
  };

  return pool;
}

export function getDb(): Database {
  const url = getConnectionString();
  const state = globalForDb.__fisioDbState;

  if (state?.db && state.url === url) {
    return state.db;
  }

  getPool();
  return globalForDb.__fisioDbState!.db!;
}

export async function closeDb(): Promise<void> {
  const state = globalForDb.__fisioDbState;
  if (state?.pool) {
    await state.pool.end();
    globalForDb.__fisioDbState = undefined;
  }
}

export { schema };
