# Employee Climate Survey Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/employee-climate-survey/design.md`
**Status**: In progress

## Handoff (next concrete step)

- Done and committed: T1–T7 (API complete; employee page `/pesquisa-de-clima` with `requireEmployee`).
- Next: T8 in `apps/web`: add `listClimateSurveys`, `createClimateSurvey`, `openClimateSurvey`, `closeClimateSurvey`, `getClimateSurveyResults` to `src/features/climate/api.ts` (+ queries invalidating `climateKeys.all`); page `src/pages/climate-admin-page.tsx` (+ test) at `/pesquisa-de-clima/gestao` with `beforeLoad: requirePermission('CLIMATE_SURVEY_MANAGE')`; create form (title), cycle list with Abrir/Encerrar (AlertDialog to confirm), results panel showing values or "Dados insuficientes"/"Os resultados aparecem depois do encerramento"; sidebar "Gestão do clima" only with the permission (`root-layout.tsx`, `app-sidebar.tsx`, root-layout test).
- Then: final gates `pnpm typecheck && pnpm lint && pnpm test && pnpm build`; Verifier pass (validation.md + `validate_state.py`); `maestri floor status ... 8/8`; `maestri ask "Claude Code"`.

---

## Test Coverage Matrix

> Generated from codebase and spec. Guidelines found: `AGENTS.md`, `apps/api/test/tenancy.integration.test.ts`, `apps/api/test/modules/permissions/permissions.test.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Zod contracts | unit | Bounds and refinements of every climate request schema | `apps/api/test/contracts/climate-contracts.test.ts` | `pnpm --filter @residencia/api exec vitest run test/contracts` |
| Permission bits & backfill | unit + integration | Bit 21 pinned; backfill SQL sets exactly bit 21 on ADMIN roles | `apps/api/test/modules/permissions/permissions.test.ts`, `apps/api/test/climate-permission-backfill.integration.test.ts` | `pnpm --filter @residencia/api exec vitest run permissions climate-permission` |
| Schema, migrations, RLS | integration | Four tables secured, composite FKs refuse cross-company rows | `apps/api/test/tenancy.integration.test.ts` | `pnpm --filter @residencia/api exec vitest run tenancy` |
| Pure answer logic | unit | `checkAnswers` and `resultsOf` against spec outcomes | `apps/api/test/modules/climate/answers.test.ts` | `pnpm --filter @residencia/api exec vitest run test/modules/climate` |
| Climate routes | integration | Status codes, audit, anonymity, concurrency, thresholds, tenancy | `apps/api/test/climate-surveys.integration.test.ts` | `pnpm --filter @residencia/api exec vitest run climate-surveys` |
| Web pages, guard, menu | unit | Rendering, validation, payloads, states, visibility | `apps/web/src/pages/climate-*.test.tsx`, `apps/web/src/router/guards.test.ts`, `apps/web/src/app/root-layout.test.tsx` | `pnpm --filter @residencia/web exec vitest run climate guards root-layout` |

## Gate Check Commands

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After contract/permission changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/web typecheck` |
| Full | After API/DB tasks | `pnpm --filter @residencia/api test` |
| Build | After the final task | `pnpm typecheck && pnpm lint && pnpm test && pnpm build` |

---

## Execution Plan

Phases run in order; tasks inside a phase run in order.

### Phase 1: Contracts and Permission

```
T1 → T2
```

### Phase 2: Storage

```
T2 → T3
```

### Phase 3: API

```
T3 → T4 → T5 → T6
```

### Phase 4: Web

```
T6 → T7 → T8
```

---

## Task Breakdown

### T1: Add climate survey contracts with unit tests

**What**: Create `packages/contracts/src/climate.ts` (constants, question/cycle/current/submit/results schemas) and export it.
**Where**: `packages/contracts/src/climate.ts`, `packages/contracts/src/index.ts`
**Depends on**: None
**Reuses**: `SurveyStatus` from `packages/contracts/src/surveys.ts`
**Requirement**: CLIM-05

**Tools**:

- MCP: NONE
- Skill: `api-and-interface-design`

**Done when**:

- [x] Score bounded to integers 1–5, text to 2000 chars, items to 1–50, exactly one of score/text per item, title trimmed 1–200
- [x] Unit tests pass: `pnpm --filter @residencia/api exec vitest run test/contracts`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(contracts): adicionar contratos da pesquisa de clima de funcionários`

---

### T2: Add CLIMATE_SURVEY_MANAGE (bit 21) with ADMIN default and backfill

**What**: Add the permission to the contracts enum and `PERMISSION_BITS`, a custom migration that sets bit 21 on existing `ADMIN` roles, and its web label and permission group.
**Where**: `packages/contracts/src/enums.ts`, `apps/api/src/modules/permissions/permissions.ts`, `apps/api/drizzle/`, `apps/web/src/lib/labels.ts`, `apps/web/src/features/admin/permission-groups.ts`
**Depends on**: T1
**Reuses**: `apps/api/drizzle/0015_denunciation_view_admin_backfill.sql`
**Requirement**: CLIM-01

**Tools**:

- MCP: NONE
- Skill: `security-and-hardening`

**Done when**:

- [x] Bit 21 pinned in `permissions.test.ts`; seeded `ADMIN` holds it, `MANAGER` and `MEDIATOR` do not
- [x] Backfill test proves the migration sets bit 21 on an `ADMIN` role and leaves other roles alone
- [x] Gate passes: `pnpm --filter @residencia/api exec vitest run permissions climate-permission` and web label/group tests

**Tests**: unit, integration
**Gate**: quick

**Commit**: `feat(permissions): adicionar permissão CLIMATE_SURVEY_MANAGE (bit 21) com backfill do ADMIN`

---

### T3: Add the four climate tables, audit actions, migrations and RLS

**What**: Define `climate_survey`, `climate_survey_question`, `climate_survey_participation` and `climate_survey_answer` in the schema; add the three `CLIMATE_SURVEY_*` audit actions (contracts, web labels); generate the migration; add the RLS migration; extend the tenancy test and `clearDatabase`.
**Where**: `apps/api/src/db/schema.ts`, `packages/contracts/src/audit.ts`, `apps/api/drizzle/`, `apps/api/test/tenancy.integration.test.ts`, `apps/api/test/support/harness.ts`, `apps/web/src/features/admin/audit-format.ts`
**Depends on**: T2
**Reuses**: `apps/api/drizzle/0024_company_ai_settings_rls.sql`, `companyOwner`, `oneOf`
**Requirement**: CLIM-02

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [x] Answer table has no employee, grouping or time column; participation has no time column
- [x] Tenancy test covers the four tables (RLS + grants) and composite FK refusals for question, participation and answer
- [x] Gate passes: `pnpm --filter @residencia/api exec vitest run tenancy persistence`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): adicionar tabelas anônimas da pesquisa de clima com RLS`

---

### T4: Implement cycle management routes with audit

**What**: `GET/POST /api/climate-surveys`, `POST /api/climate-surveys/:id/open|close`, default question set, audit entries; register the module.
**Where**: `apps/api/src/modules/climate/routes.ts`, `apps/api/src/app.ts`, `apps/api/test/climate-surveys.integration.test.ts`
**Depends on**: T3
**Reuses**: `withCompany`, `isUniqueViolation`, `recordAuditEvent`, `config.access`
**Requirement**: CLIM-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [x] Create returns a `DRAFT` cycle with the six default questions; open/close enforce `DRAFT -> OPEN -> CLOSED` and one open cycle (`409`)
- [x] Exactly one audit entry per create/open/close; `403` without the permission
- [x] Gate passes: `pnpm --filter @residencia/api exec vitest run climate-surveys`

**Tests**: integration
**Gate**: full

**Commit**: `feat(api): gerir ciclos da pesquisa de clima com auditoria`

---

### T5: Implement the current survey and anonymous single submission

**What**: `checkAnswers` (pure), `GET /api/climate-surveys/current`, `POST /api/climate-surveys/:id/responses` (answers then participation in one transaction).
**Where**: `apps/api/src/modules/climate/answers.ts`, `apps/api/src/modules/climate/routes.ts`, `apps/api/test/modules/climate/answers.test.ts`, `apps/api/test/climate-surveys.integration.test.ts`
**Depends on**: T4
**Reuses**: `withCompany`, `isUniqueViolation`, test lock-wait pattern from `test/support/admin.ts`
**Requirement**: CLIM-04, CLIM-05

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [x] Two simultaneous submissions of one employee: one `201`, one `409`, one participation row, one set of answers
- [x] A submission whose participation insert fails leaves none of its answers (deterministic lock test)
- [x] Answer rows hold no employee reference; `409` for draft/closed; `400` for mismatched answers; `403` consumer; `404` other company
- [x] Gate passes: `pnpm --filter @residencia/api exec vitest run climate`

**Tests**: unit, integration
**Gate**: full

**Commit**: `feat(api): responder a pesquisa de clima uma única vez, sem vínculo com a resposta`

---

### T6: Implement aggregated results with the minimum of respondents

**What**: `resultsOf` (pure) and `GET /api/climate-surveys/:id/results`.
**Where**: `apps/api/src/modules/climate/answers.ts`, `apps/api/src/modules/climate/routes.ts`, `apps/api/test/modules/climate/answers.test.ts`, `apps/api/test/climate-surveys.integration.test.ts`
**Depends on**: T5
**Reuses**: `CLIMATE_SURVEY_MIN_RESPONDENTS`
**Requirement**: CLIM-06

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [x] `NOT_CLOSED` for draft/open, `INSUFFICIENT_DATA` with 4 respondents, `AVAILABLE` with 5 (averages, counts)
- [x] Comments only with at least 5, alphabetical; no ids, names or timestamps in the payload
- [x] Gate passes: `pnpm --filter @residencia/api test`

**Tests**: unit, integration
**Gate**: full

**Commit**: `feat(api): resultados agregados da pesquisa de clima com mínimo de respondentes`

---

### T7: Build the employee answer page, guard, route and sidebar item

**What**: `features/climate/{api,queries}.ts`, `requireEmployee` guard, `/pesquisa-de-clima` page and route, "Pesquisa de clima" sidebar entry.
**Where**: `apps/web/src/features/climate/`, `apps/web/src/pages/climate-survey-page.tsx`, `apps/web/src/router/guards.ts`, `apps/web/src/router/routes.ts`, `apps/web/src/app/root-layout.tsx`, `apps/web/src/app/app-sidebar.tsx`
**Depends on**: T6
**Reuses**: `apiRequest`, `PageHeader`, `SurfaceCard`, `RadioGroup`, `Textarea`, `QueryError`
**Requirement**: CLIM-07

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [x] Form posts the expected payload; answered and empty states; required-question error without an API call; warning on the text field
- [x] Guard sends consumers away; the menu item shows for employees only
- [x] Gate passes: `pnpm --filter @residencia/web exec vitest run climate guards root-layout`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): página para o funcionário responder a pesquisa de clima`

---

### T8: Build the management/results page, route and sidebar item

**What**: `/pesquisa-de-clima/gestao` page (create, list, open, close with confirmation, results), route and "Gestão do clima" sidebar entry.
**Where**: `apps/web/src/pages/climate-admin-page.tsx`, `apps/web/src/router/routes.ts`, `apps/web/src/app/root-layout.tsx`, `apps/web/src/app/app-sidebar.tsx`
**Depends on**: T7
**Reuses**: `features/climate/{api,queries}.ts`, `AlertDialog`, `SurfaceCard`
**Requirement**: CLIM-08

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] Create/open/close call the API; results show values or "Dados insuficientes"
- [ ] Menu item only with `CLIMATE_SURVEY_MANAGE`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`

**Tests**: unit
**Gate**: build

**Commit**: `feat(web): página de gestão e resultados da pesquisa de clima`
