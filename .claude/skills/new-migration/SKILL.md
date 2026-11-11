---
name: new-migration
description: Change the Drizzle schema and generate a reviewed SQL migration. Use when editing apps/api/src/db/schema.ts or adding a table, column or constraint.
disable-model-invocation: true
argument-hint: <short-change-name>
---

# New database migration

`apps/api/src/db/schema.ts` is the single source migrations are generated from.
The name for this change is `$ARGUMENTS`; if it is empty, ask for a short
kebab-case one before generating.

1. **Check the tree.** Run `git status`. Any `.sql` under `apps/api/drizzle/`
   that is committed may already be applied to a shared database: never edit
   one, only add a new migration.
2. **Edit `schema.ts`.** Follow the existing conventions:
   - ids are application-assigned UUIDs;
   - every table has a `version` that updates must match and increment;
   - tables reference each other by id;
   - a rule that must hold whoever writes the row is a `CHECK` constraint beside
     its column, with the allowed values built from the `@residencia/contracts`
     enums;
   - no `companyId` column: one company per database.
3. **Generate.** `pnpm --filter @residencia/api db:generate --name $ARGUMENTS`.
   Do not edit `apps/api/drizzle/meta/` by hand; drizzle-kit owns it.
4. **Review the generated SQL.** A `NOT NULL` column on a table that may hold
   rows needs a default or a backfill. Confirm the `CHECK` constraints came out
   as written. If the SQL is wrong, change `schema.ts` and regenerate, or edit
   the new, still-untracked file.
5. **Verify.**
   - `pnpm --filter @residencia/api db:check` (schema and migrations agree);
   - `pnpm test`, which applies every migration to `residencia_test` and runs
     the persistence tests (needs `docker compose up -d postgres redis` and
     `pnpm compose:env`);
   - `pnpm typecheck` and `pnpm lint`.
6. **Report.** Name the new migration file, summarise the SQL in a sentence
   and say which checks ran. Do not commit unless asked.
