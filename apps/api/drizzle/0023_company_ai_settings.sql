CREATE TABLE "company_ai_settings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"provider" varchar(16) NOT NULL,
	"model" varchar(100) NOT NULL,
	"custom_base_url" varchar(500),
	"api_key_ciphertext" text,
	"api_key_hint" varchar(4),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "company_ai_settings_company_unique" UNIQUE("company_id"),
	CONSTRAINT "company_ai_settings_provider_valid" CHECK ("company_ai_settings"."provider" IN ('openai', 'gemini', 'anthropic')),
	CONSTRAINT "company_ai_settings_custom_base_url_https" CHECK ("company_ai_settings"."custom_base_url" IS NULL OR "company_ai_settings"."custom_base_url" ~ '^https://'),
	CONSTRAINT "company_ai_settings_key_and_hint" CHECK (("company_ai_settings"."api_key_ciphertext" IS NULL) = ("company_ai_settings"."api_key_hint" IS NULL)),
	CONSTRAINT "company_ai_settings_enabled_needs_key" CHECK (NOT "company_ai_settings"."enabled" OR "company_ai_settings"."api_key_ciphertext" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "company_ai_settings" ADD CONSTRAINT "company_ai_settings_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" IN ('REPORT_EXPORTED', 'ROLE_UPDATED', 'ROLE_PERMISSIONS_UPDATED', 'EMPLOYEE_CREATED', 'EMPLOYEE_UPDATED', 'AI_SETTINGS_UPDATED'));