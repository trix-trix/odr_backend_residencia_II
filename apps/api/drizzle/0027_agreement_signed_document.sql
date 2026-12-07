CREATE TABLE "agreement_signed_document" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"party" varchar(16) NOT NULL,
	"status" varchar(16) NOT NULL,
	"upload_expires_at" timestamp with time zone,
	"storage_key" varchar(255) NOT NULL,
	"filename" varchar(255) NOT NULL,
	"content_type" varchar(255) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" char(64),
	"signer_common_name" varchar(160),
	"issuer_common_name" varchar(160),
	"certificate_serial" varchar(128),
	"certificate_signing_time" timestamp with time zone,
	"digest_algorithm" varchar(32),
	"uploaded_by_kind" varchar(16) NOT NULL,
	"uploaded_by_id" uuid,
	"uploaded_at" timestamp with time zone NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "agreement_signed_document_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "agreement_signed_document_party_valid" CHECK ("agreement_signed_document"."party" IN ('CONSUMER', 'COLLABORATOR', 'COMPANY')),
	CONSTRAINT "agreement_signed_document_status_valid" CHECK ("agreement_signed_document"."status" IN ('PENDING', 'READY')),
	CONSTRAINT "agreement_signed_document_pending_expires" CHECK (("agreement_signed_document"."status" = 'PENDING') = ("agreement_signed_document"."upload_expires_at" IS NOT NULL)),
	CONSTRAINT "agreement_signed_document_ready_verified" CHECK (("agreement_signed_document"."status" = 'READY') = ("agreement_signed_document"."verified_at" IS NOT NULL AND "agreement_signed_document"."sha256" IS NOT NULL AND "agreement_signed_document"."signer_common_name" IS NOT NULL AND "agreement_signed_document"."digest_algorithm" IS NOT NULL)),
	CONSTRAINT "agreement_signed_document_size_positive" CHECK ("agreement_signed_document"."size_bytes" > 0),
	CONSTRAINT "agreement_signed_document_pdf_only" CHECK ("agreement_signed_document"."content_type" = 'application/pdf'),
	CONSTRAINT "agreement_signed_document_sha256_hex" CHECK ("agreement_signed_document"."sha256" IS NULL OR "agreement_signed_document"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "agreement_signed_document_uploaded_by_kind_valid" CHECK ("agreement_signed_document"."uploaded_by_kind" IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
	CONSTRAINT "agreement_signed_document_uploaded_by_id_matches_kind" CHECK (("agreement_signed_document"."uploaded_by_kind" = 'SYSTEM') = ("agreement_signed_document"."uploaded_by_id" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "agreement_signed_document" ADD CONSTRAINT "agreement_signed_document_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_signed_document" ADD CONSTRAINT "agreement_signed_document_agreement_fk" FOREIGN KEY ("company_id","agreement_id") REFERENCES "public"."agreement"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_signed_document" ADD CONSTRAINT "agreement_signed_document_acceptance_fk" FOREIGN KEY ("company_id","agreement_id","party") REFERENCES "public"."agreement_acceptance"("company_id","agreement_id","party") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_signed_document_one_ready_per_party" ON "agreement_signed_document" USING btree ("company_id","agreement_id","party") WHERE "agreement_signed_document"."status" = 'READY';--> statement-breakpoint
CREATE INDEX "agreement_signed_document_agreement_id_index" ON "agreement_signed_document" USING btree ("agreement_id");--> statement-breakpoint
CREATE INDEX "agreement_signed_document_status_expires_index" ON "agreement_signed_document" USING btree ("status","upload_expires_at");