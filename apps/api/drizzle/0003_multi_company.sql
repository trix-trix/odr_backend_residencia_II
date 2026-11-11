CREATE TABLE "company" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"slug" varchar(40) NOT NULL,
	"legal_name" varchar(200) NOT NULL,
	"trade_name" varchar(200) NOT NULL,
	"cpf_cnpj" varchar(14) NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "company_slug_unique" UNIQUE("slug"),
	CONSTRAINT "company_slug_valid" CHECK ("company"."slug" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
	CONSTRAINT "company_cpf_cnpj_digits" CHECK ("company"."cpf_cnpj" ~ '^([0-9]{11}|[0-9]{14})$')
);
--> statement-breakpoint
-- Existing rows belong to one company, so the column starts nullable and is filled before it is
-- made required.
ALTER TABLE "attachment" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "category" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "consumer" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "employee" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "role" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "sector" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "ticket" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "ticket_event" ADD COLUMN "company_id" uuid;
--> statement-breakpoint
-- Before this migration the database held one company's data, and the seeded roles of 0001 were
-- global. A database with real rows gets a `default` company that owns them: its legal data is a
-- placeholder (cpf_cnpj is all zeros) for an operator to correct, and its slug is what the
-- frontend sends as X-Company. A database holding only the seeded roles gets no company: roles
-- are created per company at signup now, so the global seeds are removed.
DO $$
DECLARE
  default_company uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM attachment) OR
       EXISTS (SELECT 1 FROM category) OR
       EXISTS (SELECT 1 FROM consumer) OR
       EXISTS (SELECT 1 FROM conversation) OR
       EXISTS (SELECT 1 FROM employee) OR
       EXISTS (SELECT 1 FROM message) OR
       EXISTS (SELECT 1 FROM sector) OR
       EXISTS (SELECT 1 FROM ticket) OR
       EXISTS (SELECT 1 FROM ticket_event) OR
       EXISTS (SELECT 1 FROM role WHERE NOT system_role) THEN
    default_company := gen_random_uuid();
    INSERT INTO company (id, version, slug, legal_name, trade_name, cpf_cnpj, enabled,
                         created_at, updated_at)
    VALUES (default_company, 0, 'default', 'Default company', 'Default', '00000000000000', TRUE,
            NOW(), NOW());
    UPDATE attachment SET company_id = default_company;
    UPDATE category SET company_id = default_company;
    UPDATE consumer SET company_id = default_company;
    UPDATE conversation SET company_id = default_company;
    UPDATE employee SET company_id = default_company;
    UPDATE message SET company_id = default_company;
    UPDATE role SET company_id = default_company;
    UPDATE sector SET company_id = default_company;
    UPDATE ticket SET company_id = default_company;
    UPDATE ticket_event SET company_id = default_company;
  ELSE
    DELETE FROM role;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "attachment" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "category" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "consumer" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "conversation" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "employee" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "message" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "role" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sector" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "ticket_event" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "category" DROP CONSTRAINT "category_name_unique";
--> statement-breakpoint
ALTER TABLE "consumer" DROP CONSTRAINT "consumer_email_unique";
--> statement-breakpoint
ALTER TABLE "consumer" DROP CONSTRAINT "consumer_cpf_unique";
--> statement-breakpoint
ALTER TABLE "employee" DROP CONSTRAINT "employee_cpf_unique";
--> statement-breakpoint
ALTER TABLE "employee" DROP CONSTRAINT "employee_gov_sub_unique";
--> statement-breakpoint
ALTER TABLE "role" DROP CONSTRAINT "role_code_unique";
--> statement-breakpoint
ALTER TABLE "role" DROP CONSTRAINT "role_name_unique";
--> statement-breakpoint
ALTER TABLE "sector" DROP CONSTRAINT "sector_name_unique";
--> statement-breakpoint
ALTER TABLE "attachment" DROP CONSTRAINT "attachment_ticket_fk";
--> statement-breakpoint
ALTER TABLE "attachment" DROP CONSTRAINT "attachment_message_fk";
--> statement-breakpoint
ALTER TABLE "category" DROP CONSTRAINT "category_default_sector_fk";
--> statement-breakpoint
ALTER TABLE "conversation" DROP CONSTRAINT "conversation_ticket_fk";
--> statement-breakpoint
ALTER TABLE "employee" DROP CONSTRAINT "employee_role_fk";
--> statement-breakpoint
ALTER TABLE "employee" DROP CONSTRAINT "employee_sector_fk";
--> statement-breakpoint
ALTER TABLE "message" DROP CONSTRAINT "message_conversation_fk";
--> statement-breakpoint
ALTER TABLE "ticket" DROP CONSTRAINT "ticket_category_fk";
--> statement-breakpoint
ALTER TABLE "ticket" DROP CONSTRAINT "ticket_consumer_fk";
--> statement-breakpoint
ALTER TABLE "ticket" DROP CONSTRAINT "ticket_sector_fk";
--> statement-breakpoint
ALTER TABLE "ticket" DROP CONSTRAINT "ticket_assignee_fk";
--> statement-breakpoint
ALTER TABLE "ticket_event" DROP CONSTRAINT "ticket_event_ticket_fk";
--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_name_unique" UNIQUE("company_id","name");
--> statement-breakpoint
ALTER TABLE "consumer" ADD CONSTRAINT "consumer_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "consumer" ADD CONSTRAINT "consumer_email_unique" UNIQUE("company_id","email");
--> statement-breakpoint
ALTER TABLE "consumer" ADD CONSTRAINT "consumer_cpf_unique" UNIQUE("company_id","cpf");
--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_cpf_unique" UNIQUE("company_id","cpf");
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_gov_sub_unique" UNIQUE("company_id","gov_sub");
--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_code_unique" UNIQUE("company_id","code");
--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_name_unique" UNIQUE("company_id","name");
--> statement-breakpoint
ALTER TABLE "sector" ADD CONSTRAINT "sector_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "sector" ADD CONSTRAINT "sector_name_unique" UNIQUE("company_id","name");
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_company_id_id_unique" UNIQUE("company_id","id");
--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_message_fk" FOREIGN KEY ("company_id","message_id") REFERENCES "public"."message"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "category" ADD CONSTRAINT "category_default_sector_fk" FOREIGN KEY ("company_id","default_sector_id") REFERENCES "public"."sector"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "consumer" ADD CONSTRAINT "consumer_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_role_fk" FOREIGN KEY ("company_id","role_id") REFERENCES "public"."role"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "employee" ADD CONSTRAINT "employee_sector_fk" FOREIGN KEY ("company_id","sector_id") REFERENCES "public"."sector"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "message" ADD CONSTRAINT "message_conversation_fk" FOREIGN KEY ("company_id","conversation_id") REFERENCES "public"."conversation"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "role" ADD CONSTRAINT "role_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "sector" ADD CONSTRAINT "sector_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_category_fk" FOREIGN KEY ("company_id","category_id") REFERENCES "public"."category"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_consumer_fk" FOREIGN KEY ("company_id","consumer_id") REFERENCES "public"."consumer"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_sector_fk" FOREIGN KEY ("company_id","sector_id") REFERENCES "public"."sector"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket" ADD CONSTRAINT "ticket_assignee_fk" FOREIGN KEY ("company_id","assignee_id") REFERENCES "public"."employee"("company_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket_event" ADD CONSTRAINT "ticket_event_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "ticket_event" ADD CONSTRAINT "ticket_event_ticket_fk" FOREIGN KEY ("company_id","ticket_id") REFERENCES "public"."ticket"("company_id","id") ON DELETE no action ON UPDATE no action;
