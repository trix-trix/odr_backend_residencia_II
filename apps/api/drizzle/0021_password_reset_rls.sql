-- Row-level security for password reset tokens (see drizzle/0004 for the rationale).
GRANT SELECT, INSERT, UPDATE, DELETE ON "password_reset_token" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "password_reset_token" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "password_reset_token" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
