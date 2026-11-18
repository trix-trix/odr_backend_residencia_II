# Ticket Assignment Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Spec**: `.specs/features/ticket-assignment/spec.md`
**Status**: Draft

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `vitest.config.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Contracts (Zod Schemas) | unit | 1:1 schema assertion, export checks | `packages/contracts/src/__test__/*.test.ts` | `corepack pnpm --filter @residencia/contracts build` |
| Route / Controller (API) | integration | All routes: happy path + edge cases + 403 authorization | `apps/api/test/**/*.integration.test.ts` | `corepack pnpm --filter @residencia/api test --run` |
| Component (UI Presentation) | unit | Happy path + state guards + button disabled states | `apps/web/src/**/*.test.tsx` | `corepack pnpm --filter @residencia/web test --run` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After tasks with unit/contract tests | `corepack pnpm --filter @residencia/contracts build && corepack pnpm --filter @residencia/web test --run` |
| Full | After integration route tasks | `corepack pnpm --filter @residencia/api test --run` |
| Build | After phase completion | `corepack pnpm typecheck && corepack pnpm --filter @residencia/api test --run && corepack pnpm --filter @residencia/web test --run` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Contracts & API Route

Tasks that establish the data contract and backend endpoint.

```
T1 → T2
```

### Phase 2: Web Client & UI Picker

Tasks that connect the query and provide the UI component.

```
T3 → T4
```

---

## Task Breakdown

### T1: Define Assignee Contracts in @residencia/contracts

**What**: Declare `AssigneeOption` schema and `AssigneeList` response array in `packages/contracts`.
**Where**: `packages/contracts/src/employee.ts`
**Depends on**: None
**Reuses**: `packages/contracts/src/employee.ts`
**Requirement**: ASSIGN-01

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [ ] `AssigneeOption` schema declared with id, name, sectorId, and sectorName
- [ ] `AssigneeList` schema exported
- [ ] Packages built cleanly: `corepack pnpm --filter @residencia/contracts build`
- [ ] No TypeScript errors across packages

**Tests**: unit
**Gate**: quick

---

### T2: Implement GET /api/company/assignees Route in API

**What**: Implement `GET /api/company/assignees` returning enabled employees filtered by caller scope.
**Where**: `apps/api/src/modules/employees/routes.ts`
**Depends on**: T1
**Reuses**: `apps/api/src/modules/employees/employees.ts`
**Requirement**: ASSIGN-01, ASSIGN-02

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [ ] Route `GET /api/company/assignees` created under company plugin
- [ ] Restricts access to staff with `TICKET_ASSIGN` or `STAFF_VIEW`
- [ ] Filters by sector when caller scope is `SECTOR`
- [ ] Integration tests verify Admin and Manager access + 403 on consumer
- [ ] Gate check passes: `corepack pnpm --filter @residencia/api test test/assignees.integration.test.ts`

**Tests**: integration
**Gate**: full

---

### T3: Implement useAssignees Query and API Client in Web

**What**: Add `listAssignees` API client and `useAssignees` React Query hook in `apps/web`.
**Where**: `apps/web/src/features/catalog/queries.ts`
**Depends on**: None
**Reuses**: `apps/web/src/features/catalog/api.ts`
**Requirement**: ASSIGN-03

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [ ] `listAssignees` function calls `GET /api/company/assignees`
- [ ] `useAssignees` hook queries assignees with proper caching
- [ ] Unit tests for catalog queries pass
- [ ] Gate check passes: `corepack pnpm --filter @residencia/web test src/features/catalog/queries.test.tsx`

**Tests**: unit
**Gate**: quick

---

### T4: Integrate Assignee Picker in TicketTriageActions

**What**: Render an assignee dropdown picker with submit button in `TicketTriageActions` for accounts with `TICKET_ASSIGN`.
**Where**: `apps/web/src/features/tickets/components/ticket-triage-actions.tsx`
**Depends on**: T3
**Reuses**: `apps/web/src/features/tickets/components/ticket-triage-actions.tsx`
**Requirement**: ASSIGN-03, ASSIGN-04

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [ ] Dropdown lists available assignees with sector distinction
- [ ] Submitting calls `useAssignTicket` with chosen `assigneeId`
- [ ] Disabled when selected employee is already the current assignee
- [ ] Unit tests in `ticket-triage-actions.test.tsx` verify picker rendering and submission
- [ ] Gate check passes: `corepack pnpm --filter @residencia/web test src/features/tickets/components/ticket-triage-actions.test.tsx`

**Tests**: unit
**Gate**: quick

---

## Phase Execution Map

```
Phase 1:  T1 ------→ T2
Phase 2:  T3 ------→ T4
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Define Assignee Contracts | 1 file change | ✅ Granular |
| T2: Implement GET /api/company/assignees | 1 endpoint + test | ✅ Granular |
| T3: Implement useAssignees Query | 1 client hook + test | ✅ Granular |
| T4: Integrate Assignee Picker | 1 component + test | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| --- | --- | --- | --- |
| T1 | None | None | ✅ Match |
| T2 | T1 | T1 | ✅ Match |
| T3 | None | None | ✅ Match |
| T4 | T3 | T3 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1: Define Assignee Contracts | Contracts (Zod Schemas) | unit | unit | ✅ OK |
| T2: Implement GET /api/company/assignees | Route / Controller (API) | integration | integration | ✅ OK |
| T3: Implement useAssignees Query | Component (UI Presentation) | unit | unit | ✅ OK |
| T4: Integrate Assignee Picker | Component (UI Presentation) | unit | unit | ✅ OK |
