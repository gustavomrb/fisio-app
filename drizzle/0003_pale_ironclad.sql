CREATE TABLE "recurrences" (
	"id" text PRIMARY KEY NOT NULL,
	"patient_id" text NOT NULL,
	"type" text NOT NULL,
	"modality" text NOT NULL,
	"address_override" text,
	"start_date" text NOT NULL,
	"end_type" text NOT NULL,
	"occurrence_count" integer,
	"end_date" text,
	"weekday_rules" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "consultations" ADD COLUMN "recurrence_id" text;--> statement-breakpoint
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "recurrences_patient_id_idx" ON "recurrences" USING btree ("patient_id","start_date");--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_recurrence_id_recurrences_id_fk" FOREIGN KEY ("recurrence_id") REFERENCES "public"."recurrences"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultations_recurrence_id_idx" ON "consultations" USING btree ("recurrence_id","scheduled_date","start_time");