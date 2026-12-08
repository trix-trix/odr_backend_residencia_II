# Company Branding and White-Labeling Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/company-branding/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `apps/api/test/attachments.integration.test.ts`, `apps/api/test/tenancy.integration.test.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Contracts (`company.ts`) & Schema | unit | Hex color validation + schema compilation | `apps/api/test/company-contract.test.ts` | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- company-contract.test.ts` |
| Migration & RLS | integration | `company_config` table + CHECKs + `company_isolation` RLS | `apps/api/test/tenancy.integration.test.ts` | `pnpm --filter @residencia/api test -- tenancy.integration.test.ts` |
| Branding & Logo API Routes | integration | Public config defaults, admin PUT, hex validation (`400`), presigned logo upload + magic-byte confirm (`413`/`415`), cross-tenant key rejection (`400`), `302` logo redirect, RLS isolation | `apps/api/test/branding.integration.test.ts` | `pnpm --filter @residencia/api test -- branding.integration.test.ts` |
| Web Theme Provider & `/administracao/empresa` | unit | Dynamic CSS variables, logo rendering, admin color/terms/logo form | `apps/web/src/features/admin/*.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After contract/web unit changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- company-contract.test.ts && pnpm --filter @residencia/web test` |
| Full | After API/DB integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Contracts, `company_config` Schema & RLS

Define branding contracts, `company_config` table, migrations, and RLS.

```
T1 → T2
```

### Phase 2: Branding Config & Logo Upload API

Implement public/admin config routes and presigned logo upload/confirm/redirect flow with co-located integration tests.

```
T3 → T4
```

### Phase 3: Web White-Label UI & Full Verification

Apply dynamic tenant theme variables, add `/administracao/empresa`, record `AD-009`, and run full monorepo build gate.

```
T5 → T6
```

---

## Task Breakdown

### T1: Add company branding contracts and company_config Drizzle schema with unit tests

**What**: Add `HexColor`, `CompanyConfigResponse`, `UpdateCompanyConfigRequest`, and logo upload schemas to `packages/contracts/src/company.ts`, add `companyConfig` table to `apps/api/src/db/schema.ts`, and add contract tests in `company-contract.test.ts`.
**Where**: `packages/contracts/src/company.ts`
**Depends on**: None
**Reuses**: `packages/contracts/src/company.ts`, `apps/api/src/db/schema.ts`
**Requirement**: BRAND-01

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `HexColor` rejects invalid CSS strings and accepts `#RRGGBB`
- [ ] Quick gate passes: `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- company-contract.test.ts`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(contracts): add company branding schemas and company_config table`

---

### T2: Generate company_config migration and RLS policy with tenancy tests

**What**: Generate Drizzle migration for `company_config`, add custom `company_isolation` RLS migration granting `residencia_app`, and verify `tenancy.integration.test.ts`.
**Where**: `apps/api/drizzle/`
**Depends on**: T1
**Reuses**: `apps/api/drizzle/0006_notification_rls.sql`
**Requirement**: BRAND-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] `pnpm --filter @residencia/api db:check` passes
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- tenancy.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): add company_config migration and rls policy`

---

### T3: Implement GET /api/company/config and PUT /api/admin/company/config with integration tests

**What**: Implement public config read (with null defaults when unconfigured) and admin upsert (`INSTALLATION_CONFIGURE`) in `apps/api/src/modules/companies/branding-routes.ts`, register in `app.ts`, and add integration tests in `apps/api/test/branding.integration.test.ts`.
**Where**: `apps/api/src/modules/companies/branding-routes.ts`
**Depends on**: T2
**Reuses**: `apps/api/src/app.ts`, `withCompany`
**Requirement**: BRAND-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Public `GET` returns defaults or saved config scoped by `X-Company`
- [ ] Admin `PUT` validates hex colors (`400` on invalid), rejects non-admins (`403`), and isolates companies via RLS
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- branding.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(companies): add public and admin company branding config endpoints`

---

### T4: Implement presigned logo upload, magic-byte confirm, and public 302 delivery with tests

**What**: Add `POST /api/admin/company/logo/upload-url`, `POST /api/admin/company/logo/confirm` (size <= 2 MB + magic bytes check + old logo cleanup), and `GET /api/company/branding/logo` (`company: 'query'`, `302` redirect) with co-located integration tests in `branding.integration.test.ts`.
**Where**: `apps/api/src/modules/companies/branding-routes.ts`
**Depends on**: T3
**Reuses**: `app.storage`, attachment magic-byte detector
**Requirement**: BRAND-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Valid PNG/JPEG/WebP upload confirms and serves via `302` redirect on `GET /api/company/branding/logo?company=<slug>`
- [ ] Oversized (`413`), disguised non-image (`415`), and cross-tenant key (`400`) are rejected and cleaned up
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- branding.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(companies): add presigned company logo upload and public delivery`

---

### T5: Build web BrandingProvider and /administracao/empresa page with unit tests

**What**: Add dynamic branding provider applying `--brand-primary`/`--brand-secondary` and header logo per company, plus `/administracao/empresa` admin form for colors, terms, contacts, and logo upload, with unit tests.
**Where**: `apps/web/src/features/admin/company-branding-page.tsx`
**Depends on**: T4
**Reuses**: `packages/contracts/src/company.ts`, existing presigned upload helper in `apps/web/src/features/attachments/`
**Requirement**: BRAND-04

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] Switching company updates CSS custom properties and logo cleanly
- [ ] `/administracao/empresa` saves config and uploads logo via presigned URL
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add dynamic company theme provider and branding admin page`

---

### T6: Record AD-009 and run full monorepo verification gate

**What**: Record `AD-009` (`company_config` white-labeling and presigned `app.storage` logo delivery) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T5
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: BRAND-01, BRAND-03

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-009` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-009 for company branding and white-labeling`

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3

T1 → T2 → T3 → T4 → T5 → T6
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Contracts & `company_config` schema + tests | `company.ts` + `schema.ts` + unit tests | ✅ Granular |
| T2: Migration & RLS + tenancy test | SQL migration + RLS policy | ✅ Granular |
| T3: Config GET/PUT routes + tests | 2 config routes + integration tests | ✅ Granular |
| T4: Presigned logo upload/confirm/redirect + tests | 3 logo routes + integration tests | ✅ Granular |
| T5: Web theme provider & admin page + tests | Theme + form + unit tests | ✅ Granular |
| T6: AD-009 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| --- | --- | --- | --- |
| T1 | None | Start of Phase 1 | ✅ Match |
| T2 | T1 | T1 → T2 | ✅ Match |
| T3 | T2 | T2 → T3 | ✅ Match |
| T4 | T3 | T3 → T4 | ✅ Match |
| T5 | T4 | T4 → T5 | ✅ Match |
| T6 | T5 | T5 → T6 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Contracts & Schema | unit | unit | ✅ OK |
| T2 | Migration & RLS | integration | integration | ✅ OK |
| T3 | Branding Config Routes | integration | integration | ✅ OK |
| T4 | Logo Upload/Delivery Routes | integration | integration | ✅ OK |
| T5 | Web Theme & Admin Page | unit | unit | ✅ OK |
| T6 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
