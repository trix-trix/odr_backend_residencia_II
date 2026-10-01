ALTER TABLE "attachment" DROP CONSTRAINT "attachment_sha256_hex";--> statement-breakpoint
ALTER TABLE "attachment" ALTER COLUMN "sha256" DROP NOT NULL;--> statement-breakpoint
-- Rows from before direct uploads went through the API whole, so they are READY.
ALTER TABLE "attachment" ADD COLUMN "status" varchar(16) DEFAULT 'READY' NOT NULL;--> statement-breakpoint
ALTER TABLE "attachment" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "attachment" ADD COLUMN "upload_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "attachment_status_upload_expires_at_index" ON "attachment" USING btree ("status","upload_expires_at");--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_status_valid" CHECK ("attachment"."status" IN ('PENDING', 'READY'));--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_pending_expires" CHECK (("attachment"."status" = 'PENDING') = ("attachment"."upload_expires_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_sha256_hex" CHECK ("attachment"."sha256" IS NULL OR "attachment"."sha256" ~ '^[0-9a-f]{64}$');