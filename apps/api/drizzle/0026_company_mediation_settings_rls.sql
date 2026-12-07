-- Row-level security for per-company mediation deadlines (see drizzle/0004 for the rationale).
GRANT SELECT, INSERT, UPDATE, DELETE ON "company_mediation_settings" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "company_mediation_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "company_mediation_settings" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
