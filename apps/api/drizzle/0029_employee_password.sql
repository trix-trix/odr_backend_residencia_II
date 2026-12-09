ALTER TABLE "audit_log" DROP CONSTRAINT "audit_log_action_valid";--> statement-breakpoint
ALTER TABLE "employee" ADD COLUMN "password_hash" varchar(512);--> statement-breakpoint
ALTER TABLE "employee" ADD COLUMN "session_generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_action_valid" CHECK ("audit_log"."action" IN ('REPORT_EXPORTED', 'ROLE_UPDATED', 'ROLE_PERMISSIONS_UPDATED', 'EMPLOYEE_CREATED', 'EMPLOYEE_UPDATED', 'EMPLOYEE_PASSWORD_SET', 'AI_SETTINGS_UPDATED'));