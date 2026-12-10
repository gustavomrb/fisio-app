CREATE TABLE "clinic_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"clinic_name" text DEFAULT 'Fisio App' NOT NULL,
	"clinic_address" text,
	"professional_name" text,
	"crefito" text,
	"logo_data_url" text,
	"evaluation_duration_minutes" integer DEFAULT 60 NOT NULL,
	"follow_up_duration_minutes" integer DEFAULT 50 NOT NULL,
	"evaluation_clinic_price_cents" integer DEFAULT 0 NOT NULL,
	"evaluation_home_price_cents" integer DEFAULT 0 NOT NULL,
	"follow_up_clinic_price_cents" integer DEFAULT 0 NOT NULL,
	"follow_up_home_price_cents" integer DEFAULT 0 NOT NULL,
	"schedule_start_hour" integer DEFAULT 7 NOT NULL,
	"schedule_end_hour" integer DEFAULT 21 NOT NULL,
	"theme_preference" text DEFAULT 'system' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"address" text,
	"notes" text,
	"status" text DEFAULT 'ativo' NOT NULL,
	"inactivated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "patients_status_idx" ON "patients" USING btree ("status");--> statement-breakpoint
CREATE INDEX "patients_name_idx" ON "patients" USING btree ("name");