import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { patients } from "./patients";

export const packages = pgTable(
  "packages",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    totalConsultations: integer("total_consultations").notNull(),
    totalPriceCents: integer("total_price_cents").notNull(),
    referenceDate: text("reference_date").notNull(),
    status: text("status").notNull().default("ativo"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("packages_patient_status_idx").on(table.patientId, table.status),
    index("packages_patient_ref_date_idx").on(
      table.patientId,
      table.referenceDate,
    ),
  ],
);
