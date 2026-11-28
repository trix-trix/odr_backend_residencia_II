-- Row-level security for the append-only LGPD audit trail (see drizzle/0004 for the rationale).
GRANT SELECT, INSERT, UPDATE, DELETE ON "audit_log" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "audit_log" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
