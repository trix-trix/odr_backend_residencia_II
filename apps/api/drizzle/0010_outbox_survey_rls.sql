-- Row-level security for the two new company-owned tables (see drizzle/0004 for the rationale). The
-- poller and dispatch worker read these as the table owner, across companies, outside RLS; the
-- request path (survey routes, analytics) reaches them only through withCompany, which this secures.
GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_outbox" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "notification_outbox" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "notification_outbox" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "satisfaction_survey" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "satisfaction_survey" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "satisfaction_survey" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
