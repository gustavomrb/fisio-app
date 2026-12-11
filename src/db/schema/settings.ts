import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const CLINIC_SETTINGS_ID = "default";

export const clinicSettings = pgTable("clinic_settings", {
  id: text("id").primaryKey().default(CLINIC_SETTINGS_ID),
  clinicName: text("clinic_name").notNull().default("Fisio App"),
  clinicAddress: text("clinic_address"),
  professionalName: text("professional_name"),
  crefito: text("crefito"),
  logoDataUrl: text("logo_data_url"),
  evaluationDurationMinutes: integer("evaluation_duration_minutes")
    .notNull()
    .default(60),
  followUpDurationMinutes: integer("follow_up_duration_minutes")
    .notNull()
    .default(50),
  evaluationClinicPriceCents: integer("evaluation_clinic_price_cents")
    .notNull()
    .default(0),
  evaluationHomePriceCents: integer("evaluation_home_price_cents")
    .notNull()
    .default(0),
  followUpClinicPriceCents: integer("follow_up_clinic_price_cents")
    .notNull()
    .default(0),
  followUpHomePriceCents: integer("follow_up_home_price_cents")
    .notNull()
    .default(0),
  defaultPackageConsultations: integer("default_package_consultations")
    .notNull()
    .default(10),
  defaultPackagePriceCents: integer("default_package_price_cents")
    .notNull()
    .default(0),
  scheduleStartHour: integer("schedule_start_hour").notNull().default(7),
  scheduleEndHour: integer("schedule_end_hour").notNull().default(21),
  themePreference: text("theme_preference").notNull().default("system"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
