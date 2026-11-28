ALTER TABLE "agreement" ADD COLUMN "signature_provider" varchar(16) DEFAULT 'INTERNAL' NOT NULL;--> statement-breakpoint
ALTER TABLE "agreement" ADD COLUMN "external_envelope_id" varchar(160);--> statement-breakpoint
ALTER TABLE "agreement" ADD COLUMN "external_signing_url" varchar(500);--> statement-breakpoint
ALTER TABLE "agreement" ADD COLUMN "external_status" varchar(16) DEFAULT 'NONE' NOT NULL;--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signer_name" varchar(160);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signer_identifier" varchar(64);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signer_document_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signer_ip" varchar(64);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signer_user_agent" varchar(255);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signature_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "signature_provider" varchar(16);--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD COLUMN "external_signature_id" varchar(160);--> statement-breakpoint
CREATE INDEX "agreement_external_envelope_id_index" ON "agreement" USING btree ("external_envelope_id");--> statement-breakpoint
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_signature_provider_valid" CHECK ("agreement"."signature_provider" IN ('INTERNAL', 'GOVBR', 'CLICKSIGN', 'DOCUSIGN'));--> statement-breakpoint
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_external_status_valid" CHECK ("agreement"."external_status" IN ('NONE', 'PENDING', 'SIGNED', 'DECLINED', 'EXPIRED'));--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD CONSTRAINT "agreement_acceptance_signature_hash_format" CHECK ("agreement_acceptance"."signature_hash" IS NULL OR "agreement_acceptance"."signature_hash" ~ '^[0-9a-f]{64}$');