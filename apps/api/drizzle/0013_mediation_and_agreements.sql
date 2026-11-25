CREATE TABLE "agreement" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"mediation_id" uuid,
	"terms" text NOT NULL,
	"terms_hash" varchar(64) NOT NULL,
	"status" varchar(16) NOT NULL,
	"acceptance_deadline_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"effective_at" timestamp with time zone,
	CONSTRAINT "agreement_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "agreement_status_valid" CHECK ("agreement"."status" IN ('PENDING', 'EFFECTIVE', 'EXPIRED')),
	CONSTRAINT "agreement_terms_hash_format" CHECK ("agreement"."terms_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "agreement_effective_has_timestamp" CHECK (("agreement"."status" = 'EFFECTIVE') = ("agreement"."effective_at" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "agreement_acceptance" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"agreement_id" uuid NOT NULL,
	"party" varchar(16) NOT NULL,
	"accepted" boolean,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "agreement_acceptance_unique" UNIQUE("company_id","agreement_id","party"),
	CONSTRAINT "agreement_acceptance_party_valid" CHECK ("agreement_acceptance"."party" IN ('CONSUMER', 'COLLABORATOR', 'COMPANY')),
	CONSTRAINT "agreement_acceptance_answered_has_timestamp" CHECK (("agreement_acceptance"."accepted" IS NULL) = ("agreement_acceptance"."accepted_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "mediation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"mediator_id" uuid,
	"conversation_id" uuid,
	"status" varchar(24) NOT NULL,
	"refusal_justification" varchar(1000),
	"response_deadline_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mediation_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "mediation_status_valid" CHECK ("mediation"."status" IN ('FORWARDED', 'REFUSED', 'IN_PROGRESS', 'AGREEMENT_PENDING', 'CLOSED')),
	CONSTRAINT "mediation_refused_has_justification" CHECK (("mediation"."status" = 'REFUSED') = ("mediation"."refusal_justification" IS NOT NULL)),
	CONSTRAINT "mediation_closed_has_timestamp" CHECK (("mediation"."status" IN ('CLOSED', 'REFUSED')) = ("mediation"."closed_at" IS NOT NULL)),
	CONSTRAINT "mediation_started_before_closed" CHECK ("mediation"."started_at" IS NULL OR "mediation"."closed_at" IS NULL OR "mediation"."started_at" <= "mediation"."closed_at")
);
--> statement-breakpoint
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement" ADD CONSTRAINT "agreement_mediation_fk" FOREIGN KEY ("company_id","mediation_id") REFERENCES "public"."mediation"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD CONSTRAINT "agreement_acceptance_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ADD CONSTRAINT "agreement_acceptance_agreement_fk" FOREIGN KEY ("company_id","agreement_id") REFERENCES "public"."agreement"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_mediator_fk" FOREIGN KEY ("company_id","mediator_id") REFERENCES "public"."employee"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mediation" ADD CONSTRAINT "mediation_conversation_fk" FOREIGN KEY ("company_id","conversation_id") REFERENCES "public"."conversation"("company_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agreement_one_pending_per_ticket" ON "agreement" USING btree ("company_id","ticket_id") WHERE "agreement"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "agreement_ticket_id_index" ON "agreement" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "agreement_mediation_id_index" ON "agreement" USING btree ("mediation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mediation_one_active_per_ticket" ON "mediation" USING btree ("company_id","ticket_id") WHERE "mediation"."status" IN ('FORWARDED', 'IN_PROGRESS', 'AGREEMENT_PENDING');--> statement-breakpoint
CREATE INDEX "mediation_company_id_status_index" ON "mediation" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX "mediation_ticket_id_index" ON "mediation" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "mediation_mediator_id_index" ON "mediation" USING btree ("mediator_id");