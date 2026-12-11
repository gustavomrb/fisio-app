import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "@/db";

let migrated = false;

export async function ensureTestDbMigrated(): Promise<void> {
  if (migrated) return;
  const db = getDb();
  await migrate(db, {
    migrationsFolder: path.resolve(process.cwd(), "drizzle"),
  });
  migrated = true;
}

export async function resetTestDatabase(): Promise<void> {
  await ensureTestDbMigrated();
  const db = getDb();
  await db.execute(
    sql`TRUNCATE TABLE "charges", "clinical_evolutions", "clinical_assessments", "consultations", "packages", "recurrences", "patients", "clinic_settings", "session", "account", "verification", "rate_limit", "user" RESTART IDENTITY CASCADE`,
  );
}

export { closeDb };
