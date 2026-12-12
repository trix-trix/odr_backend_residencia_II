CREATE TABLE "climate_survey" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"title" varchar(200) NOT NULL,
	"status" varchar(16) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "climate_survey_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "climate_survey_status_valid" CHECK ("climate_survey"."status" IN ('DRAFT', 'OPEN', 'CLOSED')),
	CONSTRAINT "climate_survey_opened_unless_draft" CHECK (("climate_survey"."status" = 'DRAFT') = ("climate_survey"."opened_at" IS NULL)),
	CONSTRAINT "climate_survey_closed_when_closed" CHECK (("climate_survey"."status" = 'CLOSED') = ("climate_survey"."closed_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "climate_survey_answer" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"score" integer,
	"text" varchar(2000),
	CONSTRAINT "climate_survey_answer_one_value" CHECK (("climate_survey_answer"."score" IS NULL) <> ("climate_survey_answer"."text" IS NULL)),
	CONSTRAINT "climate_survey_answer_score_range" CHECK ("climate_survey_answer"."score" IS NULL OR "climate_survey_answer"."score" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "climate_survey_participation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	CONSTRAINT "climate_survey_participation_unique" UNIQUE("company_id","survey_id","employee_id")
);
--> statement-breakpoint
CREATE TABLE "climate_survey_question" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"prompt" varchar(500) NOT NULL,
	"answer_type" varchar(16) NOT NULL,
	"required" boolean NOT NULL,
	CONSTRAINT "climate_survey_question_survey_id_unique" UNIQUE("company_id","survey_id","id"),
	CONSTRAINT "climate_survey_question_position_unique" UNIQUE("company_id","survey_id","position"),
	CONSTRAINT "climate_survey_question_answer_type_valid" CHECK ("climate_survey_question"."answer_type" IN ('SCORE', 'TEXT')),
	CONSTRAINT "climate_survey_question_position_positive" CHECK ("climate_survey_question"."position" >= 1)
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "climate_survey" ADD CONSTRAINT "climate_survey_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_answer" ADD CONSTRAINT "climate_survey_answer_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_answer" ADD CONSTRAINT "climate_survey_answer_question_fk" FOREIGN KEY ("company_id","survey_id","question_id") REFERENCES "public"."climate_survey_question"("company_id","survey_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_participation" ADD CONSTRAINT "climate_survey_participation_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_participation" ADD CONSTRAINT "climate_survey_participation_survey_fk" FOREIGN KEY ("company_id","survey_id") REFERENCES "public"."climate_survey"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_participation" ADD CONSTRAINT "climate_survey_participation_employee_fk" FOREIGN KEY ("company_id","employee_id") REFERENCES "public"."employee"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_question" ADD CONSTRAINT "climate_survey_question_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "climate_survey_question" ADD CONSTRAINT "climate_survey_question_survey_fk" FOREIGN KEY ("company_id","survey_id") REFERENCES "public"."climate_survey"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "climate_survey_one_open_per_company" ON "climate_survey" USING btree ("company_id") WHERE "climate_survey"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX "climate_survey_company_created_index" ON "climate_survey" USING btree ("company_id","created_at");--> statement-breakpoint
CREATE INDEX "climate_survey_answer_question_index" ON "climate_survey_answer" USING btree ("company_id","survey_id","question_id");--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" IN ('REPORT_EXPORTED', 'ROLE_UPDATED', 'ROLE_PERMISSIONS_UPDATED', 'EMPLOYEE_CREATED', 'EMPLOYEE_UPDATED', 'AI_SETTINGS_UPDATED', 'CLIMATE_SURVEY_CREATED', 'CLIMATE_SURVEY_OPENED', 'CLIMATE_SURVEY_CLOSED'));