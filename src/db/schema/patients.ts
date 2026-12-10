import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const patients = pgTable(
  "patients",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    phone: text("phone"),
    address: text("address"),
    notes: text("notes"),
    status: text("status").notNull().default("ativo"),
    inactivatedAt: timestamp("inactivated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("patients_status_idx").on(table.status),
    index("patients_name_idx").on(table.name),
  ],
);
