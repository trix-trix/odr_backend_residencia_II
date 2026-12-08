# Satisfaction Survey Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/satisfaction-survey/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `packages/contracts/src/surveys.ts`, `apps/api/test/tenancy.integration.test.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Drizzle Schema Definition | none | Typecheck + lint; verified with SQL migration & RLS in T2 | `apps/api/src/db/schema.ts` | `pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/api lint` |
| SQL Migrations & RLS Policies | integration | 4 new tables + composite FKs + `company_isolation` RLS verified in PostgreSQL | `apps/api/test/tenancy.integration.test.ts`, `apps/api/test/persistence.integration.test.ts` | `pnpm --filter @residencia/api test -- tenancy.integration.test.ts persistence.integration.test.ts` |
| Survey Admin & Consumer Routes | integration | Default seeding, admin template replacement, consumer GET/POST, validation (400), auth (403/404), duplicate & open-ticket conflicts (409), optional closure | `apps/api/test/surveys.integration.test.ts` | `pnpm --filter @residencia/api test -- surveys.integration.test.ts` |
| Web Survey Card & Admin Editor | unit | Dynamic `SCORE`/`CHOICE`/`TEXT` rendering, validation, submission, answered state | `apps/web/src/features/surveys/*.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After schema/contract/web unit changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/web test` |
| Full | After API/DB integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Schema, Migrations, and RLS

Add the 4 survey tables, generate migrations, and enable `company_isolation` RLS.

```
T1 → T2
```

### Phase 2: Survey API (Admin Config & Consumer Submission)

Implement default seeding, admin survey replacement, and consumer ticket survey endpoints with co-located integration tests.

```
T3 → T4
```

### Phase 3: Web UI and Full Verification

Build consumer survey card, admin survey editor, record `AD-007`, and run full monorepo build gate.

```
T5 → T6
```

---

## Task Breakdown

### T1: Add survey tables to Drizzle schema and TicketSurveyStatusResponse contract

**What**: Add `survey`, `surveyQuestion`, `surveySubmission`, and `surveyAnswer` tables to `apps/api/src/db/schema.ts` and `TicketSurveyStatusResponse` to `packages/contracts/src/surveys.ts`.
**Where**: `apps/api/src/db/schema.ts`
**Depends on**: None
**Reuses**: `packages/contracts/src/surveys.ts`, `companyOwner`, `oneOf` helpers
**Requirement**: SURV-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] All 4 tables defined with composite FKs, CHECKs, and partial unique active-satisfaction index
- [ ] Quick gate passes: `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/api lint`

**Tests**: none
**Gate**: quick

**Commit**: `feat(db): add survey, question, submission, and answer tables to schema`

---

### T2: Generate survey migrations, add RLS policies, and verify tenancy/persistence tests

**What**: Generate Drizzle SQL migration for the 4 survey tables, create custom RLS migration granting `residencia_app` and enabling `company_isolation` on all 4 tables, and verify `tenancy.integration.test.ts` and `persistence.integration.test.ts`.
**Where**: `apps/api/drizzle/`
**Depends on**: T1
**Reuses**: `apps/api/drizzle/0006_notification_rls.sql`
**Requirement**: SURV-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] `pnpm --filter @residencia/api db:check` passes
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- tenancy.integration.test.ts persistence.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): add migrations and rls policies for survey tables`

---

### T3: Implement admin satisfaction survey endpoints and default seeding with integration tests

**What**: Implement `ensureDefaultSatisfactionSurvey`, `GET /api/admin/surveys/satisfaction`, and `PUT /api/admin/surveys/satisfaction` (closing old template and inserting new `OPEN` survey atomically), register `surveyRoutes` in `app.ts`, and add co-located integration tests in `apps/api/test/surveys.integration.test.ts`.
**Where**: `apps/api/src/modules/surveys/routes.ts`
**Depends on**: T2
**Reuses**: `packages/contracts/src/surveys.ts`, `apps/api/src/app.ts`
**Requirement**: SURV-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Default 3-score + 1-text survey seeds idempotently on first access
- [ ] Admin `PUT` replaces active template without mutating historical closed templates
- [ ] Non-admin callers receive `403`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- surveys.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(surveys): add admin satisfaction survey configuration endpoints`

---

### T4: Implement consumer GET/POST /api/tickets/:id/survey endpoints with integration tests

**What**: Add `GET /api/tickets/:id/survey` and `POST /api/tickets/:id/survey` in `apps/api/src/modules/surveys/service.ts` and `routes.ts` enforcing consumer ownership, `RESOLVED`/`CLOSED` status, strict answer validation against question bounds/choices, and single-submission uniqueness (`409` on duplicate), with co-located integration tests.
**Where**: `apps/api/src/modules/surveys/service.ts`
**Depends on**: T3
**Reuses**: `canReadTicket`, `apps/api/test/surveys.integration.test.ts`
**Requirement**: SURV-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Consumer can read and submit once while ticket is `RESOLVED` or `CLOSED`
- [ ] Open tickets and duplicate submissions return `409`; invalid answers return `400`; staff POST returns `403`; other consumers/companies return `404`
- [ ] Closing a `RESOLVED` ticket without a survey continues to succeed
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- surveys.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(surveys): add consumer post-resolution survey read and submit endpoints`

---

### T5: Build web consumer TicketSurveyCard and admin SatisfactionSurveyEditor with unit tests

**What**: Create `apps/web/src/features/surveys/` API client, dynamic `TicketSurveyCard` rendered on resolved/closed tickets for consumers, and `SatisfactionSurveyEditor` in `/administracao`, with unit tests.
**Where**: `apps/web/src/features/surveys/components/ticket-survey-card.tsx`
**Depends on**: T4
**Reuses**: `packages/contracts/src/surveys.ts`, shadcn UI components
**Requirement**: SURV-04

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] Consumer card renders dynamic `SCORE`, `CHOICE`, and `TEXT` questions and shows confirmation after submit
- [ ] Admin editor loads and saves custom satisfaction questions
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add satisfaction survey evaluation card and admin editor`

---

### T6: Record AD-007 and run full monorepo verification gate

**What**: Record `AD-007` (optional post-resolution dynamic satisfaction surveys with immutable template versioning) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T5
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: SURV-01, SURV-03

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-007` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-007 for dynamic satisfaction surveys`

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
| T1: Schema & contract | `schema.ts` + `surveys.ts` | ✅ Granular |
| T2: Migrations & RLS | SQL migrations + tenancy/persistence tests | ✅ Granular |
| T3: Admin survey endpoints + tests | `routes.ts` + integration tests | ✅ Granular |
| T4: Consumer survey endpoints + tests | `service.ts` + integration tests | ✅ Granular |
| T5: Web survey card & editor + tests | `apps/web/src/features/surveys/` + unit tests | ✅ Granular |
| T6: AD-007 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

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
| T1 | Drizzle Schema Definition | none | none | ✅ OK |
| T2 | SQL Migrations & RLS Policies | integration | integration | ✅ OK |
| T3 | Survey Admin Routes | integration | integration | ✅ OK |
| T4 | Survey Consumer Routes | integration | integration | ✅ OK |
| T5 | Web Survey Card & Admin Editor | unit | unit | ✅ OK |
| T6 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
