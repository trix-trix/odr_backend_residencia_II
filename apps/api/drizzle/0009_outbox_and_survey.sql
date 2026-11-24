CREATE TABLE "notification_outbox" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"channel" varchar(16) NOT NULL,
	"recipient_kind" varchar(16) NOT NULL,
	"recipient_id" uuid,
	"ticket_id" uuid,
	"type" varchar(32) NOT NULL,
	"subject" varchar(200) NOT NULL,
	"body" text NOT NULL,
	"status" varchar(16) NOT NULL,
	"attempts" integer NOT NULL,
	"last_error" varchar(500),
	"created_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "notification_outbox_channel_valid" CHECK ("notification_outbox"."channel" IN ('EMAIL')),
	CONSTRAINT "notification_outbox_type_valid" CHECK ("notification_outbox"."type" IN ('STATUS_CHANGED', 'MEDIATION_STARTED', 'AGREEMENT_PENDING', 'NEW_MESSAGE', 'MISSING_TOP_LEVEL_ALERT', 'EMAIL_DELIVERY_FAILED')),
	CONSTRAINT "notification_outbox_status_valid" CHECK ("notification_outbox"."status" IN ('PENDING', 'QUEUED', 'SENT', 'FAILED', 'SKIPPED')),
	CONSTRAINT "notification_outbox_recipient_kind_valid" CHECK ("notification_outbox"."recipient_kind" IN ('CONSUMER', 'EMPLOYEE')),
	CONSTRAINT "notification_outbox_recipient_present" CHECK ("notification_outbox"."recipient_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "satisfaction_survey" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"consumer_id" uuid NOT NULL,
	"status" varchar(16) NOT NULL,
	"score" integer,
	"comment" varchar(2000),
	"created_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone,
	CONSTRAINT "satisfaction_survey_ticket_unique" UNIQUE("company_id","ticket_id"),
	CONSTRAINT "satisfaction_survey_status_valid" CHECK ("satisfaction_survey"."status" IN ('PENDING', 'ANSWERED')),
	CONSTRAINT "satisfaction_survey_score_range" CHECK ("satisfaction_survey"."score" IS NULL OR "satisfaction_survey"."score" BETWEEN 1 AND 5),
	CONSTRAINT "satisfaction_survey_answered_complete" CHECK (("satisfaction_survey"."status" = 'ANSWERED') = ("satisfaction_survey"."score" IS NOT NULL AND "satisfaction_survey"."answered_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "satisfaction_survey" ADD CONSTRAINT "satisfaction_survey_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "satisfaction_survey" ADD CONSTRAINT "satisfaction_survey_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "satisfaction_survey" ADD CONSTRAINT "satisfaction_survey_consumer_fk" FOREIGN KEY ("company_id","consumer_id") REFERENCES "public"."consumer"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_outbox_status_index" ON "notification_outbox" USING btree ("status");--> statement-breakpoint
CREATE INDEX "satisfaction_survey_status_index" ON "satisfaction_survey" USING btree ("company_id","status");