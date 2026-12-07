CREATE TABLE "company_mediation_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"response_days" integer NOT NULL,
	"agreement_acceptance_days" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "company_mediation_settings_company_unique" UNIQUE("company_id"),
	CONSTRAINT "company_mediation_settings_response_days_range" CHECK ("company_mediation_settings"."response_days" BETWEEN 1 AND 90),
	CONSTRAINT "company_mediation_settings_acceptance_days_range" CHECK ("company_mediation_settings"."agreement_acceptance_days" BETWEEN 1 AND 90)
);
--> statement-breakpoint
ALTER TABLE "mediation" DROP CONSTRAINT "mediation_status_valid";--> statement-breakpoint
ALTER TABLE "mediation" DROP CONSTRAINT "mediation_closed_has_timestamp";--> statement-breakpoint
ALTER TABLE "company_mediation_settings" ADD CONSTRAINT "company_mediation_settings_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_status_valid" CHECK ("mediation"."status" IN ('FORWARDED', 'REFUSED', 'IN_PROGRESS', 'AGREEMENT_PENDING', 'CLOSED', 'DEADLINE_EXPIRED'));--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_closed_has_timestamp" CHECK (("mediation"."status" IN ('CLOSED', 'REFUSED', 'DEADLINE_EXPIRED')) = ("mediation"."closed_at" IS NOT NULL));