-- Row-level security for company_branding (see drizzle/0004 for the rationale). The public and admin
-- branding routes reach it only through withCompany, which this secures.
GRANT SELECT, INSERT, UPDATE, DELETE ON "company_branding" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "company_branding" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "company_branding" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
