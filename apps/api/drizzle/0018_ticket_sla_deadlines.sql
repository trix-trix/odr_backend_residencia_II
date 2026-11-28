ALTER TABLE "ticket" ADD COLUMN "first_response_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "first_responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "consumer_reply_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "sla_breached_at" timestamp with time zone;--> statement-breakpoint
UPDATE "ticket" SET "first_response_due_at" = "created_at" + INTERVAL '10 days' WHERE "first_response_due_at" IS NULL;--> statement-breakpoint
UPDATE "ticket" SET "first_responded_at" = "resolved_at" WHERE "first_responded_at" IS NULL AND "resolved_at" IS NOT NULL;--> statement-breakpoint
UPDATE "ticket" SET "consumer_reply_due_at" = "resolved_at" + INTERVAL '10 days' WHERE "consumer_reply_due_at" IS NULL AND "resolved_at" IS NOT NULL AND "status" = 'RESOLVED';--> statement-breakpoint
ALTER TABLE "ticket" ALTER COLUMN "first_response_due_at" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "ticket_sla_overdue_index" ON "ticket" USING btree ("company_id","first_response_due_at") WHERE "ticket"."first_responded_at" IS NULL AND "ticket"."sla_breached_at" IS NULL;
