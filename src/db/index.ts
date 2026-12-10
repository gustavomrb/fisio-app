import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

type GlobalDbState = {
  pool: Pool;
  db: Database;
  url: string;
};

const globalForDb = globalThis as unknown as {
  __fisioDbState?: GlobalDbState;
};

function ensureDbState(): GlobalDbState {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL não configurada. Defina DATABASE_URL no ambiente ou em .env.local.",
    );
  }

  const state = globalForDb.__fisioDbState;
  if (state && state.url === url) {
    return state;
  }

  const pool = new Pool({ connectionString: url });
  const nextState: GlobalDbState = {
    pool,
    db: drizzle(pool, { schema }),
    url,
  };
  globalForDb.__fisioDbState = nextState;
  return nextState;
}

export function getDb(): Database {
  return ensureDbState().db;
}

export async function closeDb(): Promise<void> {
  const state = globalForDb.__fisioDbState;
  if (state) {
    await state.pool.end();
    globalForDb.__fisioDbState = undefined;
  }
}

export { schema };
