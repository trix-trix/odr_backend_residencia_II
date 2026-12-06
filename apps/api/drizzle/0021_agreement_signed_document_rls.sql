-- Row-level security for externally signed PAdES agreement documents (see drizzle/0004 for the rationale).
GRANT SELECT, INSERT, UPDATE, DELETE ON "agreement_signed_document" TO residencia_app;
--> statement-breakpoint
ALTER TABLE "agreement_signed_document" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "agreement_signed_document" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
