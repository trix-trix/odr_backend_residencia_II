CREATE TABLE "notification" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"consumer_id" uuid,
	"employee_id" uuid,
	"ticket_id" uuid,
	"type" varchar(32) NOT NULL,
	"content" varchar(500) NOT NULL,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "notification_recipient_valid" CHECK (("notification"."consumer_id" IS NOT NULL)::int + ("notification"."employee_id" IS NOT NULL)::int = 1),
	CONSTRAINT "notification_type_valid" CHECK ("notification"."type" IN ('STATUS_CHANGED', 'MEDIATION_STARTED', 'AGREEMENT_PENDING', 'NEW_MESSAGE', 'MISSING_TOP_LEVEL_ALERT', 'EMAIL_DELIVERY_FAILED'))
);
--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "incident_date" varchar(10);--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "involved" varchar(500);--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "proposed_solution" varchar(1000);--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "submission_key" uuid;--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "submission_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_consumer_fk" FOREIGN KEY ("company_id","consumer_id") REFERENCES "public"."consumer"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_employee_fk" FOREIGN KEY ("company_id","employee_id") REFERENCES "public"."employee"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_consumer_index" ON "notification" USING btree ("company_id","consumer_id");--> statement-breakpoint
CREATE INDEX "notification_employee_index" ON "notification" USING btree ("company_id","employee_id");--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_submission_unique" UNIQUE("company_id","consumer_id","submission_key");