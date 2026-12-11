import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { packages } from "./packages";
import { patients } from "./patients";

export interface RecurrenceWeekdayRuleRecord {
  /** 0 = Segunda-feira ... 6 = Domingo */
  weekday: number;
  startTime: string;
  durationMinutes: number;
}

export const recurrences = pgTable(
  "recurrences",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    type: text("type").notNull(),
    modality: text("modality").notNull(),
    addressOverride: text("address_override"),
    startDate: text("start_date").notNull(),
    endType: text("end_type").notNull(),
    occurrenceCount: integer("occurrence_count"),
    endDate: text("end_date"),
    weekdayRules: jsonb("weekday_rules")
      .$type<RecurrenceWeekdayRuleRecord[]>()
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("recurrences_patient_id_idx").on(table.patientId, table.startDate),
  ],
);

export const consultations = pgTable(
  "consultations",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id, { onDelete: "restrict" }),
    recurrenceId: text("recurrence_id").references(() => recurrences.id, {
      onDelete: "set null",
    }),
    packageId: text("package_id").references(() => packages.id, {
      onDelete: "restrict",
    }),
    priceCents: integer("price_cents"),
    noShowWaived: boolean("no_show_waived").notNull().default(false),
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
    index("consultations_recurrence_id_idx").on(
      table.recurrenceId,
      table.scheduledDate,
      table.startTime,
    ),
    index("consultations_status_idx").on(table.status),
    index("consultations_package_id_idx").on(table.packageId, table.status),
  ],
);
