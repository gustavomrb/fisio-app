import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { consultations } from "./consultations";
import { patients } from "./patients";

export const clinicalAssessments = pgTable(
  "clinical_assessments",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    consultationId: text("consultation_id")
      .unique()
      .references(() => consultations.id, { onDelete: "restrict" }),
    assessmentDate: text("assessment_date").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("clinical_assessments_patient_date_idx").on(
      table.patientId,
      table.assessmentDate,
    ),
  ],
);

export const clinicalEvolutions = pgTable(
  "clinical_evolutions",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    consultationId: text("consultation_id")
      .notNull()
      .unique()
      .references(() => consultations.id, { onDelete: "restrict" }),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("clinical_evolutions_patient_created_idx").on(
      table.patientId,
      table.createdAt,
    ),
  ],
);
