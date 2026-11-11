CREATE TABLE "attachment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"ticket_id" uuid,
	"message_id" uuid,
	"storage_key" varchar(255) NOT NULL,
	"filename" varchar(255) NOT NULL,
	"content_type" varchar(255) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" char(64) NOT NULL,
	"uploaded_by_kind" varchar(16) NOT NULL,
	"uploaded_by_id" uuid,
	"uploaded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "attachment_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "attachment_has_exactly_one_owner" CHECK (("attachment"."ticket_id" IS NULL) <> ("attachment"."message_id" IS NULL)),
	CONSTRAINT "attachment_size_positive" CHECK ("attachment"."size_bytes" > 0),
	CONSTRAINT "attachment_sha256_hex" CHECK ("attachment"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "attachment_uploaded_by_kind_valid" CHECK ("attachment"."uploaded_by_kind" IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
	CONSTRAINT "attachment_uploaded_by_id_matches_kind" CHECK (("attachment"."uploaded_by_kind" = 'SYSTEM') = ("attachment"."uploaded_by_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" varchar(255),
	"default_sector_id" uuid,
	"default_priority" varchar(16),
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "category_name_unique" UNIQUE("name"),
	CONSTRAINT "category_default_priority_valid" CHECK ("category"."default_priority" IS NULL OR "category"."default_priority" IN ('LOW', 'MEDIUM', 'HIGH'))
);
--> statement-breakpoint
CREATE TABLE "consumer" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"name" varchar(120),
	"cpf" varchar(11),
	"email" varchar(254),
	"phone" varchar(20),
	"password_hash" varchar(512),
	"key_selector" varchar(32),
	"key_verifier_hash" varchar(64),
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "consumer_email_unique" UNIQUE("email"),
	CONSTRAINT "consumer_cpf_unique" UNIQUE("cpf"),
	CONSTRAINT "consumer_key_selector_unique" UNIQUE("key_selector"),
	CONSTRAINT "consumer_email_normalized" CHECK ("consumer"."email" IS NULL OR "consumer"."email" = LOWER(TRIM("consumer"."email"))),
	CONSTRAINT "consumer_password_credential_complete" CHECK (("consumer"."email" IS NULL AND "consumer"."password_hash" IS NULL) OR ("consumer"."email" IS NOT NULL AND "consumer"."password_hash" IS NOT NULL)),
	CONSTRAINT "consumer_key_credential_complete" CHECK (("consumer"."key_selector" IS NULL AND "consumer"."key_verifier_hash" IS NULL) OR ("consumer"."key_selector" IS NOT NULL AND "consumer"."key_verifier_hash" IS NOT NULL)),
	CONSTRAINT "consumer_has_a_credential" CHECK ("consumer"."password_hash" IS NOT NULL OR "consumer"."key_verifier_hash" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "conversation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"ticket_id" uuid NOT NULL,
	"type" varchar(16) NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "conversation_ticket_type_unique" UNIQUE("ticket_id","type"),
	CONSTRAINT "conversation_type_valid" CHECK ("conversation"."type" IN ('ATTENDANCE', 'MEDIATION')),
	CONSTRAINT "conversation_closed_after_opened" CHECK ("conversation"."closed_at" IS NULL OR "conversation"."closed_at" >= "conversation"."opened_at")
);
--> statement-breakpoint
CREATE TABLE "employee" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"name" varchar(120) NOT NULL,
	"cpf" varchar(11) NOT NULL,
	"email" varchar(254),
	"gov_sub" varchar(255),
	"role_id" uuid NOT NULL,
	"sector_id" uuid,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "employee_cpf_unique" UNIQUE("cpf"),
	CONSTRAINT "employee_gov_sub_unique" UNIQUE("gov_sub"),
	CONSTRAINT "employee_cpf_digits" CHECK ("employee"."cpf" ~ '^[0-9]{11}$'),
	CONSTRAINT "employee_email_normalized" CHECK ("employee"."email" IS NULL OR "employee"."email" = LOWER(TRIM("employee"."email")))
);
--> statement-breakpoint
CREATE TABLE "message" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"conversation_id" uuid NOT NULL,
	"author_kind" varchar(16) NOT NULL,
	"author_id" uuid,
	"content" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "message_author_kind_valid" CHECK ("message"."author_kind" IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
	CONSTRAINT "message_author_id_matches_kind" CHECK (("message"."author_kind" = 'SYSTEM') = ("message"."author_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "role" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"code" varchar(32),
	"name" varchar(80) NOT NULL,
	"description" varchar(255),
	"permission_mask" bigint DEFAULT 0 NOT NULL,
	"scope" varchar(16) NOT NULL,
	"system_role" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "role_code_unique" UNIQUE("code"),
	CONSTRAINT "role_name_unique" UNIQUE("name"),
	CONSTRAINT "role_code_valid" CHECK ("role"."code" IS NULL OR "role"."code" IN ('MEDIATOR', 'MANAGER', 'ADMIN')),
	CONSTRAINT "role_scope_valid" CHECK ("role"."scope" IN ('SELF', 'SECTOR', 'FILIAL', 'INSTALLATION')),
	CONSTRAINT "role_permission_mask_non_negative" CHECK ("role"."permission_mask" >= 0),
	CONSTRAINT "role_system_has_code" CHECK ("role"."system_role" = FALSE OR "role"."code" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "sector" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"name" varchar(120) NOT NULL,
	"description" varchar(255),
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sector_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "ticket" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"type" varchar(16) NOT NULL,
	"category_id" uuid NOT NULL,
	"problem" varchar(255) NOT NULL,
	"details" text,
	"status" varchar(24) NOT NULL,
	"priority" varchar(16),
	"consumer_id" uuid NOT NULL,
	"tracking_code" varchar(32) NOT NULL,
	"sector_id" uuid,
	"assignee_id" uuid,
	"resolution_path" varchar(16),
	"resolution" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "ticket_tracking_code_unique" UNIQUE("tracking_code"),
	CONSTRAINT "ticket_type_valid" CHECK ("ticket"."type" IN ('RECLAMACAO', 'DENUNCIA')),
	CONSTRAINT "ticket_status_valid" CHECK ("ticket"."status" IN ('SUBMITTED', 'ROUTED', 'IN_SERVICE', 'IN_NEGOTIATION', 'IN_MEDIATION', 'RESOLVED', 'CLOSED')),
	CONSTRAINT "ticket_priority_valid" CHECK ("ticket"."priority" IS NULL OR "ticket"."priority" IN ('LOW', 'MEDIUM', 'HIGH')),
	CONSTRAINT "ticket_resolution_path_valid" CHECK ("ticket"."resolution_path" IS NULL OR "ticket"."resolution_path" IN ('NEGOTIATION', 'MEDIATION', 'OTHER')),
	CONSTRAINT "ticket_closed_has_timestamp" CHECK (("ticket"."status" = 'CLOSED') = ("ticket"."closed_at" IS NOT NULL)),
	CONSTRAINT "ticket_resolved_before_closed" CHECK ("ticket"."resolved_at" IS NULL OR "ticket"."closed_at" IS NULL OR "ticket"."resolved_at" <= "ticket"."closed_at")
);
--> statement-breakpoint
CREATE TABLE "ticket_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"ticket_id" uuid NOT NULL,
	"kind" varchar(32) NOT NULL,
	"actor_kind" varchar(16) NOT NULL,
	"actor_id" uuid,
	"note" varchar(500),
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ticket_event_actor_kind_valid" CHECK ("ticket_event"."actor_kind" IN ('CONSUMER', 'EMPLOYEE', 'SYSTEM')),
	CONSTRAINT "ticket_event_actor_id_matches_kind" CHECK (("ticket_event"."actor_kind" = 'SYSTEM') = ("ticket_event"."actor_id" IS NULL)),
	CONSTRAINT "ticket_event_kind_valid" CHECK ("ticket_event"."kind" IN ('SUBMITTED', 'ROUTED', 'ASSIGNED', 'PRIORITISED', 'REPLIED', 'STATUS_CHANGED', 'RESOLUTION_PATH_CHOSEN', 'MEDIATION_ACCEPTED', 'MEDIATION_REFUSED', 'AGREEMENT_RECORDED', 'NO_AGREEMENT_RECORDED', 'RESULT_FORMALISED', 'RESOLVED', 'CLOSED'))
);
--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_ticket_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."ticket"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_message_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_default_sector_fk" FOREIGN KEY ("default_sector_id") REFERENCES "public"."sector"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_ticket_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."ticket"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_role_fk" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_sector_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sector"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_conversation_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_category_fk" FOREIGN KEY ("category_id") REFERENCES "public"."category"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_consumer_fk" FOREIGN KEY ("consumer_id") REFERENCES "public"."consumer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_sector_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."sector"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_assignee_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."employee"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_event" ADD CONSTRAINT "ticket_event_ticket_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."ticket"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachment_ticket_id_index" ON "attachment" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "attachment_message_id_index" ON "attachment" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "category_default_sector_id_index" ON "category" USING btree ("default_sector_id");--> statement-breakpoint
CREATE INDEX "employee_role_id_index" ON "employee" USING btree ("role_id");--> statement-breakpoint
CREATE INDEX "employee_sector_id_index" ON "employee" USING btree ("sector_id");--> statement-breakpoint
CREATE INDEX "message_conversation_id_sent_at_index" ON "message" USING btree ("conversation_id","sent_at");--> statement-breakpoint
CREATE INDEX "ticket_consumer_id_index" ON "ticket" USING btree ("consumer_id");--> statement-breakpoint
CREATE INDEX "ticket_assignee_id_index" ON "ticket" USING btree ("assignee_id");--> statement-breakpoint
CREATE INDEX "ticket_sector_id_status_index" ON "ticket" USING btree ("sector_id","status");--> statement-breakpoint
CREATE INDEX "ticket_category_id_index" ON "ticket" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "ticket_event_ticket_id_occurred_at_index" ON "ticket_event" USING btree ("ticket_id","occurred_at");