# Mediation and Agreements Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/mediation-agreements/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `apps/api/package.json`, `apps/api/test/*.integration.test.ts`, `apps/web/src/features/mediation/*.test.ts(x)`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Drizzle Schema Definition | none | - (typecheck + lint gate; DB round-trip and RLS verified in migration task) | `apps/api/src/db/schema.ts` | `pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/api lint` |
| SQL Migrations & RLS Policies | integration | Schema round-trips, CHECK constraints, composite FKs, and `company_isolation` RLS verified against real PostgreSQL | `apps/api/test/persistence.integration.test.ts`, `apps/api/test/tenancy.integration.test.ts` | `pnpm --filter @residencia/api test -- tenancy.integration.test.ts persistence.integration.test.ts` |
| Mediation & Agreement Routes / Service | integration | All 10 routes: happy paths, 1:1 to spec ACs, all listed edge cases (400/403/404/409), concurrency race, and cross-tenant isolation | `apps/api/test/mediation.integration.test.ts`, `apps/api/test/agreements.integration.test.ts` | `pnpm --filter @residencia/api test -- mediation.integration.test.ts agreements.integration.test.ts` |
| Conversation Route Alignment | integration | `MEDIATION` conversation messaging by consumer, mediator, supervisor, and closed-conversation `409` | `apps/api/test/conversations.integration.test.ts` | `pnpm --filter @residencia/api test -- conversations.integration.test.ts` |
| Web Mediation Feature | unit | Existing web client, queries, and panels pass cleanly against `@residencia/contracts` | `apps/web/src/features/mediation/*.test.ts(x)` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After schema/type-only changes | `pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/api lint` |
| Full | After tasks with API/DB integration tests | `pnpm --filter @residencia/api test` |
| Build | After phase completion or final verification | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Schema, Migrations, and RLS Foundation

Database tables, Drizzle migration, and PostgreSQL RLS policy.

```
T1 → T2
```

### Phase 2: Mediation Lifecycle API

Core mediation forwarding, queue listing, acceptance, refusal, and closure with co-located integration tests.

```
T3 → T4 → T5
```

### Phase 3: Agreements and No-Agreement API

Settlement agreement drafting, consumer acceptance/refusal, and formal no-agreement recording with co-located integration tests.

```
T6 → T7
```

### Phase 4: Conversation Alignment and End-to-End Verification

Align `MEDIATION` conversation permissions and verify web + full monorepo build/tests.

```
T8 → T9
```

---

## Task Breakdown

### T1: Add mediation, agreement, and agreement_acceptance tables to Drizzle schema

**What**: Define `mediation`, `agreement`, and `agreementAcceptance` tables with composite `(company_id, id)` FKs, `CHECK` constraints, partial unique active-mediation index, and exported types in Drizzle schema.
**Where**: `apps/api/src/db/schema.ts`
**Depends on**: None
**Reuses**: `companyOwner`, `oneOf`, `values`, `timestamptz` helpers in `apps/api/src/db/schema.ts`
**Requirement**: MED-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] `mediation`, `agreement`, and `agreementAcceptance` tables added with all columns, composite FKs, CHECK constraints, and indexes from `design.md`
- [ ] Quick gate passes: `pnpm --filter @residencia/api typecheck && pnpm --filter @residencia/api lint`

**Tests**: none
**Gate**: quick

**Commit**: `feat(db): add mediation and agreement tables to drizzle schema`

---

### T2: Generate Drizzle migrations, add RLS policies, and verify tenancy/persistence tests

**What**: Generate SQL migration for the three new tables, create custom RLS migration granting `residencia_app` and enabling `company_isolation` on all three tables, and add persistence/RLS assertions.
**Where**: `apps/api/drizzle/`
**Depends on**: T1
**Reuses**: `apps/api/drizzle/0006_notification_rls.sql`, `apps/api/test/tenancy.integration.test.ts`
**Requirement**: MED-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] `pnpm --filter @residencia/api db:generate --name mediation_agreements` generated clean SQL including partial unique index
- [ ] Custom RLS migration grants `SELECT, INSERT, UPDATE, DELETE` to `residencia_app` and creates `company_isolation` policy on `mediation`, `agreement`, and `agreement_acceptance`
- [ ] `pnpm --filter @residencia/api db:check` passes
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- tenancy.integration.test.ts persistence.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): add migrations and rls policies for mediation tables`

---

### T3: Implement mediation forwarding, queue listing, and route registration with integration tests

**What**: Implement `forwardToMediation`, `listMediations`, and `listTicketMediations` in `modules/mediation/service.ts`, register `mediationRoutes` in `app.ts`, and add co-located integration tests in `apps/api/test/mediation.integration.test.ts`.
**Where**: `apps/api/src/modules/mediation/routes.ts`
**Depends on**: T2
**Reuses**: `canReadTicket`, `readableTicketsCondition` (`apps/api/src/modules/tickets/access.ts`), `packages/contracts/src/mediation.ts`
**Requirement**: MED-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `POST /api/tickets/:id/mediations`, `GET /api/tickets/:id/mediations`, and `GET /api/mediations` implemented and registered in `apps/api/src/app.ts`
- [ ] Duplicate active mediation (`23505`) and invalid ticket status return `409`; unauthorized callers get `403`; out-of-scope/cross-tenant callers get `404`
- [ ] Integration tests cover forward, queue pagination/status/scope filtering, ticket mediations list, and edge cases (>= 6 tests)
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- mediation.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(mediation): add mediation forwarding and queue listing endpoints`

---

### T4: Implement mediation accept and refuse endpoints with concurrency tests

**What**: Add `acceptMediation` (`POST /api/mediations/:id/accept`) and `refuseMediation` (`POST /api/mediations/:id/refuse`) with atomic ticket/conversation/event/notification updates and co-located integration tests including concurrent accept race.
**Where**: `apps/api/src/modules/mediation/service.ts`
**Depends on**: T3
**Reuses**: `apps/api/src/modules/mediation/routes.ts`, `apps/api/test/mediation.integration.test.ts`
**Requirement**: MED-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `accept` transitions mediation to `IN_PROGRESS`, sets `mediatorId` and `ticket.assigneeId = account.id`, moves ticket to `IN_MEDIATION`, opens/reuses `MEDIATION` conversation, and appends `MEDIATION_ACCEPTED`
- [ ] `refuse` transitions mediation to `REFUSED` (persisting full 1000-char justification, truncating `ticket_event.note` to 500 chars), returns ticket to `IN_SERVICE`, and allows re-forwarding
- [ ] Concurrent `accept` race test proves exactly one `200` and one `409`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- mediation.integration.test.ts` (>= 11 tests)

**Tests**: integration
**Gate**: full

**Commit**: `feat(mediation): add mediation accept and refuse endpoints`

---

### T5: Implement mediation close endpoint with integration tests

**What**: Add `closeMediation` (`POST /api/mediations/:id/close`) handling `AGREEMENT` (requiring an `EFFECTIVE` agreement, moving ticket to `RESOLVED`) and `NO_AGREEMENT` (returning ticket to `IN_SERVICE`), closing the `MEDIATION` conversation, and adding co-located integration tests.
**Where**: `apps/api/src/modules/mediation/service.ts`
**Depends on**: T4
**Reuses**: `apps/api/src/modules/mediation/routes.ts`, `apps/api/test/mediation.integration.test.ts`
**Requirement**: MED-04

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `POST /api/mediations/:id/close` validates `IN_PROGRESS` or `AGREEMENT_PENDING`, closes `MEDIATION` conversation, and updates parent ticket status per `outcome`
- [ ] Closing with `AGREEMENT` without an `EFFECTIVE` agreement returns `409 Conflict`
- [ ] Integration tests cover both outcomes, permission boundaries, and invalid state transitions (>= 15 tests total in `mediation.integration.test.ts`)
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- mediation.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(mediation): add mediation close endpoint`

---

### T6: Implement agreement drafting and listing endpoints with integration tests

**What**: Add `createAgreement` (`POST /api/tickets/:id/agreements`) with SHA-256 `termsHash`, implicit `COMPANY` acceptance, and `AGREEMENT_PENDING` mediation sync, plus `listTicketAgreements` (`GET /api/tickets/:id/agreements`) with lazy `EXPIRED` derivation and co-located integration tests.
**Where**: `apps/api/src/modules/mediation/service.ts`
**Depends on**: T5
**Reuses**: `packages/contracts/src/mediation.ts`, `apps/api/src/modules/mediation/routes.ts`
**Requirement**: MED-05

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `POST /api/tickets/:id/agreements` validates future `acceptanceDeadlineAt` (`400` if past) and `mediationId` ownership (`400` if mismatched), stores SHA-256 `termsHash`, and records `COMPANY` accepted + `CONSUMER` pending
- [ ] `GET /api/tickets/:id/agreements` returns agreements newest-first with lazy `EXPIRED` status for overdue `PENDING` rows
- [ ] Integration tests in `apps/api/test/agreements.integration.test.ts` pass (>= 6 tests)
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- agreements.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(mediation): add agreement drafting and listing endpoints`

---

### T7: Implement consumer agreement answer and no-agreement endpoints with integration tests

**What**: Add `answerAgreement` (`POST /api/agreements/:id/accept`) enforcing consumer-only access, `termsHash` match, deadline check, and atomic `EFFECTIVE` → ticket `RESOLVED` transition, plus `recordNoAgreement` (`POST /api/tickets/:id/no-agreement`) with co-located integration tests.
**Where**: `apps/api/src/modules/mediation/service.ts`
**Depends on**: T6
**Reuses**: `packages/contracts/src/mediation.ts`, `apps/api/test/agreements.integration.test.ts`
**Requirement**: MED-06, MED-07

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Consumer accept (`accepted: true`) with matching `termsHash` transitions agreement to `EFFECTIVE`, closes active mediation + `MEDIATION` conversation, and transitions ticket to `RESOLVED` (`resolutionPath = 'MEDIATION'`)
- [ ] Consumer refuse (`accepted: false`) transitions agreement to `EXPIRED` and returns `AGREEMENT_PENDING` mediation to `IN_PROGRESS`
- [ ] Staff calling `/accept` gets `403`; wrong `termsHash`, expired deadline, or re-answer gets `409`
- [ ] `POST /api/tickets/:id/no-agreement` closes active mediation + conversation, returns ticket to `IN_SERVICE`, and appends `NO_AGREEMENT_RECORDED`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- agreements.integration.test.ts` (>= 14 tests)

**Tests**: integration
**Gate**: full

**Commit**: `feat(mediation): add agreement acceptance and no-agreement endpoints`

---

### T8: Align MEDIATION conversation messaging permissions and add tests

**What**: Update `POST /api/conversations/:id/messages` so mediators with `MEDIATION_CONDUCT` assigned to the ticket/mediation can send messages in `MEDIATION` conversations, and add integration tests covering open and closed `MEDIATION` conversations.
**Where**: `apps/api/src/modules/conversations/routes.ts`
**Depends on**: T7
**Reuses**: `apps/api/test/conversations.integration.test.ts`
**Requirement**: MED-08

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Mediator, consumer, and supervisor can post in open `MEDIATION` conversation (`201`)
- [ ] Closed `MEDIATION` conversation rejects new messages with `409 Conflict`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- conversations.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(conversations): support mediation conversation participation`

---

### T9: Record AD-003, update STATE.md, and run full monorepo verification gate

**What**: Record `AD-003` (dedicated mediation & agreement tables + lifecycle transition rules) in `.specs/STATE.md` and run the full monorepo gate (`typecheck`, `lint`, `build`, API + Web tests) to confirm frontend and backend alignment.
**Where**: `.specs/STATE.md`
**Depends on**: T8
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: MED-01, MED-08

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-003` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`
- [ ] Zero regressions in existing API and web tests (including `apps/web/src/features/mediation/*.test.ts(x)`)

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-003 for mediation and agreements architecture`

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3 → Phase 4

T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Schema tables | 1 file (`schema.ts`) | ✅ Granular |
| T2: Migrations & RLS | SQL migrations + RLS check | ✅ Granular |
| T3: Forward & list mediation + tests | 3 read/forward endpoints + co-located tests | ✅ Granular |
| T4: Accept & refuse mediation + tests | 2 lifecycle endpoints + concurrency test | ✅ Granular |
| T5: Close mediation + tests | 1 lifecycle endpoint + co-located tests | ✅ Granular |
| T6: Draft & list agreements + tests | 2 agreement endpoints + co-located tests | ✅ Granular |
| T7: Answer agreement & no-agreement + tests | 2 formalization endpoints + co-located tests | ✅ Granular |
| T8: Conversation alignment + tests | 1 route permission check + tests | ✅ Granular |
| T9: AD-003 & full build gate | `.specs/STATE.md` + full monorepo gate | ✅ Granular |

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
| T7 | T6 | T6 → T7 | ✅ Match |
| T8 | T7 | T7 → T8 | ✅ Match |
| T9 | T8 | T8 → T9 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Drizzle Schema Definition | none | none | ✅ OK |
| T2 | SQL Migrations & RLS Policies | integration | integration | ✅ OK |
| T3 | Mediation Routes / Service | integration | integration | ✅ OK |
| T4 | Mediation Routes / Service | integration | integration | ✅ OK |
| T5 | Mediation Routes / Service | integration | integration | ✅ OK |
| T6 | Agreement Routes / Service | integration | integration | ✅ OK |
| T7 | Agreement Routes / Service | integration | integration | ✅ OK |
| T8 | Conversation Route Alignment | integration | integration | ✅ OK |
| T9 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
