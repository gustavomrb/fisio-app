import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { patients } from "./patients";

export const consultations = pgTable(
  "consultations",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    type: text("type").notNull(),
    modality: text("modality").notNull(),
    status: text("status").notNull().default("agendada"),
    scheduledDate: text("scheduled_date").notNull(),
    startTime: text("start_time").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    addressOverride: text("address_override"),
    statusNote: text("status_note"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("consultations_scheduled_date_idx").on(
      table.scheduledDate,
      table.startTime,
    ),
    index("consultations_patient_id_idx").on(
      table.patientId,
      table.scheduledDate,
    ),
    index("consultations_status_idx").on(table.status),
  ],
);
