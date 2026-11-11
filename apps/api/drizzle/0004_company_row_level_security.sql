-- Row-level security: the request path runs as `residencia_app` with `app.company_id` set (see
-- withCompany in src/db/index.ts) and sees only that company's rows. This is not modelled in the
-- Drizzle schema, which has no useful representation of roles and policies.
--
-- RLS is ENABLEd, not FORCEd, so the table owner bypasses it. That is deliberate: signup, company
-- lookup, migrations and attachment maintenance work across companies as the owner. It also means
-- a connection that never does SET ROLE is not protected, which is why every company-owned query
-- on the request path goes through withCompany.
--
-- A new company-owned table needs a migration repeating GRANT, ENABLE ROW LEVEL SECURITY and the
-- policy below; the persistence tests fail if one is missing. `company` itself is not secured.
--
-- Creating the role needs CREATEROLE (or superuser); the migrating user must also be able to
-- SET ROLE to it, which GRANT ... TO CURRENT_USER arranges.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'residencia_app') THEN
    CREATE ROLE residencia_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint
GRANT residencia_app TO CURRENT_USER;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO residencia_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON
  "role",
  "consumer",
  "sector",
  "employee",
  "category",
  "ticket",
  "ticket_event",
  "conversation",
  "message",
  "attachment"
TO residencia_app;
--> statement-breakpoint
ALTER TABLE "role" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- NULLIF: after a transaction-local set_config, the setting reads as '' rather than unset on a
-- reused connection, and '' is not a uuid. Either way no company is selected and no row matches.
CREATE POLICY company_isolation ON "role" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "consumer" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "consumer" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "sector" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "sector" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "employee" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "employee" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "category" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "category" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ticket" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "ticket" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "ticket_event" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "ticket_event" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "conversation" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "conversation" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "message" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "message" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "attachment" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY company_isolation ON "attachment" TO residencia_app
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
