import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { consultations } from "./consultations";
import { packages } from "./packages";
import { patients } from "./patients";

export const charges = pgTable(
  "charges",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    origin: text("origin").notNull(),
    consultationId: text("consultation_id")
      .unique()
      .references(() => consultations.id, { onDelete: "restrict" }),
    packageId: text("package_id")
      .unique()
      .references(() => packages.id, { onDelete: "restrict" }),
    description: text("description").notNull(),
    amountCents: integer("amount_cents").notNull(),
    referenceDate: text("reference_date").notNull(),
    status: text("status").notNull().default("pendente"),
    paidAt: text("paid_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("charges_patient_status_idx").on(table.patientId, table.status),
    index("charges_status_idx").on(table.status),
    index("charges_reference_date_idx").on(table.referenceDate),
    index("charges_paid_at_idx").on(table.paidAt),
  ],
);
