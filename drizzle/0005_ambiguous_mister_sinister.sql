CREATE TABLE "packages" (
	"id" text PRIMARY KEY NOT NULL,
	"patient_id" text NOT NULL,
	"total_consultations" integer NOT NULL,
	"total_price_cents" integer NOT NULL,
	"reference_date" text NOT NULL,
	"status" text DEFAULT 'ativo' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "charges" (
	"id" text PRIMARY KEY NOT NULL,
	"patient_id" text NOT NULL,
	"origin" text NOT NULL,
	"consultation_id" text,
	"package_id" text,
	"description" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"reference_date" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"paid_at" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "charges_consultation_id_unique" UNIQUE("consultation_id"),
	CONSTRAINT "charges_package_id_unique" UNIQUE("package_id")
);
--> statement-breakpoint
ALTER TABLE "consultations" ADD COLUMN "package_id" text;--> statement-breakpoint
ALTER TABLE "consultations" ADD COLUMN "price_cents" integer;--> statement-breakpoint
ALTER TABLE "consultations" ADD COLUMN "no_show_waived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "packages" ADD CONSTRAINT "packages_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_consultation_id_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."consultations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "packages_patient_status_idx" ON "packages" USING btree ("patient_id","status");--> statement-breakpoint
CREATE INDEX "packages_patient_ref_date_idx" ON "packages" USING btree ("patient_id","reference_date");--> statement-breakpoint
CREATE INDEX "charges_patient_status_idx" ON "charges" USING btree ("patient_id","status");--> statement-breakpoint
CREATE INDEX "charges_status_idx" ON "charges" USING btree ("status");--> statement-breakpoint
CREATE INDEX "charges_reference_date_idx" ON "charges" USING btree ("reference_date");--> statement-breakpoint
CREATE INDEX "charges_paid_at_idx" ON "charges" USING btree ("paid_at");--> statement-breakpoint
ALTER TABLE "consultations" ADD CONSTRAINT "consultations_package_id_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."packages"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultations_package_id_idx" ON "consultations" USING btree ("package_id","status");