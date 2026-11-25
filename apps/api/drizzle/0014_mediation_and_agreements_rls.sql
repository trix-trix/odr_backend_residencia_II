-- Row-level security for the mediation tables (see drizzle/0004 for the rationale). The mediation
-- routes reach them only through withCompany, which this secures.
GRANT SELECT, INSERT, UPDATE, DELETE ON "mediation" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "mediation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "mediation" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "agreement" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "agreement" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "agreement" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "agreement_acceptance" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "agreement_acceptance" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "agreement_acceptance" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
