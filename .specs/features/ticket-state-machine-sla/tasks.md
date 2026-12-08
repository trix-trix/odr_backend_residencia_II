# Ticket State Machine and SLA Control Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/ticket-state-machine-sla/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `apps/api/package.json`, `apps/api/test/ticket-actions.integration.test.ts`, `apps/web/src/features/tickets/`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Shared Contracts (`@residencia/contracts`) | unit | Schema validation for `SlaStatus`, `ReopenTicketRequest`, and updated `TicketSummary`/`TicketResponse` | `apps/api/test/contracts/*.test.ts` | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api typecheck` |
| Pure State Machine & SLA Helpers | unit | 100% of `(TicketStatus, TicketAction)` matrix combinations + `computeSlaStatus` boundary cases (`ON_TRACK`, `DUE_TODAY`, `OVERDUE`, `MET`) | `apps/api/test/modules/tickets/state-machine.test.ts` | `pnpm --filter @residencia/api test -- state-machine.test.ts` |
| DB Migration & Backfill | integration | Migration applies cleanly with backfill on existing rows; persistence and tenancy tests pass | `apps/api/test/persistence.integration.test.ts`, `apps/api/test/tenancy.integration.test.ts` | `pnpm --filter @residencia/api test -- persistence.integration.test.ts tenancy.integration.test.ts` |
| Ticket Action & Conversation Routes | integration | All transitions (`resolution-path`, `reopen`, `route`, `assign`, `resolve`, `close`), SLA timestamps, and idempotent `checkOverdueTicketSlas` | `apps/api/test/ticket-actions.integration.test.ts`, `apps/api/test/conversations.integration.test.ts` | `pnpm --filter @residencia/api test -- ticket-actions.integration.test.ts conversations.integration.test.ts` |
| Web SLA Badges & Reopen UI | unit | Accessible badges for all 4 `SlaStatus` values + reopen action flow on resolved tickets | `apps/web/src/features/tickets/components/sla-badge.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After pure unit/contract/web changes | `pnpm --filter @residencia/api test -- state-machine.test.ts && pnpm --filter @residencia/web test` |
| Full | After API/DB integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Contracts, State Machine, and SLA Pure Logic

Shared schemas and exhaustively unit-tested pure transition and SLA modules.

```
T1 → T2
```

### Phase 2: Database Migration and API Integration

Add SLA columns with backfill, wire state machine + new endpoints (`resolution-path`, `reopen`), first-response capture, and overdue sweep.

```
T3 → T4 → T5 → T6
```

### Phase 3: Web UI and Full Verification

Render SLA badges in staff queues, add reopen control on resolved tickets, and run full monorepo build gate.

```
T7 → T8
```

---

## Task Breakdown

### T1: Add SlaStatus, ReopenTicketRequest, and SLA fields to shared contracts

**What**: Add `SlaStatus` enum to `packages/contracts/src/enums.ts`, add `ReopenTicketRequest` and SLA fields (`firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`, `slaStatus`) to `TicketSummary`/`TicketResponse` in `packages/contracts/src/tickets.ts`, and verify contract tests/build.
**Where**: `packages/contracts/src/tickets.ts`
**Depends on**: None
**Reuses**: Existing Zod patterns in `packages/contracts/src/tickets.ts`
**Requirement**: SLA-04

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `SlaStatus`, `ReopenTicketRequest`, and SLA fields exported from `@residencia/contracts`
- [ ] Unit contract test covers valid and invalid `ReopenTicketRequest` and `SlaStatus`
- [ ] `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- contracts` passes

**Tests**: unit
**Gate**: quick

**Commit**: `feat(contracts): add sla status, deadlines, and reopen ticket schemas`

---

### T2: Implement pure ticket state machine and SLA calculation helpers with unit tests

**What**: Create `state-machine.ts` (complete 7-status transition matrix) and `sla.ts` (`addCalendarDays`, `computeSlaStatus`), with exhaustive unit tests covering every `(status, action)` pair and SLA boundary.
**Where**: `apps/api/src/modules/tickets/state-machine.ts`
**Depends on**: T1
**Reuses**: `TicketStatus`, `SlaStatus` from `@residencia/contracts`
**Requirement**: SLA-01, SLA-04

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Every `(TicketStatus, TicketAction)` pair verified in `apps/api/test/modules/tickets/state-machine.test.ts`
- [ ] `computeSlaStatus` unit-tested for `ON_TRACK`, `DUE_TODAY` (<= 24h), `OVERDUE`, and `MET`
- [ ] Quick gate passes: `pnpm --filter @residencia/api test -- state-machine.test.ts`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(tickets): add formal state machine and sla calculation helpers`

---

### T3: Add SLA columns to ticket schema, generate backfilled migration, and update fixtures

**What**: Add `firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`, and `slaBreachedAt` to `ticket` in `apps/api/src/db/schema.ts`, generate Drizzle migration with SQL backfill for existing rows and partial overdue index, update test support helpers, and run persistence/tenancy tests.
**Where**: `apps/api/src/db/schema.ts`
**Depends on**: T2
**Reuses**: `apps/api/src/db/schema.ts`, `apps/api/test/support/`
**Requirement**: SLA-03

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] Migration includes backfill (`created_at + INTERVAL '10 days'`, `resolved_at`) before `SET NOT NULL`
- [ ] `pnpm --filter @residencia/api db:check` passes
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- persistence.integration.test.ts tenancy.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): add sla deadline columns and backfill migration on ticket`

---

### T4: Wire formal state machine, resolution-path, and reopen endpoints in ticket actions

**What**: Replace provisional status guards in `actions.ts` with `assertTransitionAllowed`, generalize `act()` for `actorKind`, add `POST /api/tickets/:id/resolution-path` and `POST /api/tickets/:id/reopen`, populate SLA timestamps on submit/resolve/reopen, and add integration tests.
**Where**: `apps/api/src/modules/tickets/actions.ts`
**Depends on**: T3
**Reuses**: `state-machine.ts`, `sla.ts`, `apps/api/src/modules/tickets/routes.ts`
**Requirement**: SLA-02, SLA-04

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `POST /api/tickets` sets `firstResponseDueAt = createdAt + 10 days`; `response()` includes all SLA fields and `slaStatus`
- [ ] `POST /api/tickets/:id/resolution-path` supports `NEGOTIATION` and `OTHER` and rejects direct `MEDIATION` with `409`
- [ ] `POST /api/tickets/:id/reopen` allows consumer or `TICKET_ASSIGN` supervisor to move `RESOLVED -> IN_SERVICE`, clearing `resolvedAt` and `consumerReplyDueAt` while preserving `firstRespondedAt`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- ticket-actions.integration.test.ts ticket-submission.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(tickets): enforce formal state machine, resolution-path, and reopen routes`

---

### T5: Record firstRespondedAt on first staff conversation reply with integration tests

**What**: Update `POST /api/conversations/:id/messages` so the first `EMPLOYEE` message on a ticket sets `ticket.firstRespondedAt = now` when still null, without overwriting an existing value, and verify in `conversations.integration.test.ts`.
**Where**: `apps/api/src/modules/conversations/routes.ts`
**Depends on**: T4
**Reuses**: `apps/api/test/conversations.integration.test.ts`
**Requirement**: SLA-04

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] First staff reply sets `firstRespondedAt` and moves `slaStatus` to `MET`
- [ ] Subsequent staff replies and consumer replies do not alter `firstRespondedAt`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- conversations.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(conversations): record ticket firstRespondedAt on first staff reply`

---

### T6: Implement idempotent checkOverdueTicketSlas sweep with integration tests

**What**: Implement `checkOverdueTicketSlas(db, now)` in `apps/api/src/modules/tickets/sla.ts` to mark overdue unresponded tickets with `slaBreachedAt`, append a `SYSTEM` `STATUS_CHANGED` event, and notify the assignee at most once, with integration tests.
**Where**: `apps/api/src/modules/tickets/sla.ts`
**Depends on**: T5
**Reuses**: `apps/api/src/modules/attachments/maintenance.ts`
**Requirement**: SLA-05

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Overdue unresponded tickets get `slaBreachedAt`, one `SYSTEM` event, and assignee notification
- [ ] Running the sweep twice produces zero duplicate events or notifications
- [ ] Full gate passes: `pnpm --filter @residencia/api test`

**Tests**: integration
**Gate**: full

**Commit**: `feat(tickets): add idempotent overdue sla breach sweep`

---

### T7: Add accessible SLA badges and reopen ticket UI in apps/web with unit tests

**What**: Create `SlaBadge` component for `ON_TRACK`, `DUE_TODAY`, `OVERDUE`, and `MET`, render it in staff ticket lists, add `reopenTicket` API client + button on resolved tickets, update web fixtures, and add unit tests.
**Where**: `apps/web/src/features/tickets/components/sla-badge.tsx`
**Depends on**: T6
**Reuses**: `apps/web/src/features/tickets/api.ts`, shadcn `Badge`
**Requirement**: SLA-06

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] `SlaBadge` renders accessible text labels and contrast styling for all 4 `SlaStatus` values
- [ ] Resolved ticket view offers "Reabrir chamado" for consumer and `TICKET_ASSIGN` supervisors
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): display sla status badges and reopen ticket action`

---

### T8: Record AD-004 and run full monorepo verification gate

**What**: Record `AD-004` (formal ODR ticket state machine, reopening policy, and 10-calendar-day SLA model) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T7
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: SLA-01, SLA-06

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-004` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-004 for ticket state machine and sla rules`

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3

T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Shared contracts | `packages/contracts/src/tickets.ts` + `enums.ts` | ✅ Granular |
| T2: Pure state machine + SLA helpers + tests | Pure domain logic + unit tests | ✅ Granular |
| T3: DB schema + backfilled migration + fixtures | Schema + SQL migration + tests | ✅ Granular |
| T4: Ticket action routes + tests | `actions.ts` + integration tests | ✅ Granular |
| T5: First-response capture + tests | `conversations/routes.ts` + tests | ✅ Granular |
| T6: Overdue SLA sweep + tests | `sla.ts` sweep + tests | ✅ Granular |
| T7: Web SLA badge & reopen UI + tests | `sla-badge.tsx` + web tests | ✅ Granular |
| T8: AD-004 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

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

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Shared Contracts | unit | unit | ✅ OK |
| T2 | Pure State Machine & SLA Helpers | unit | unit | ✅ OK |
| T3 | DB Migration & Backfill | integration | integration | ✅ OK |
| T4 | Ticket Action Routes | integration | integration | ✅ OK |
| T5 | Conversation Route Alignment | integration | integration | ✅ OK |
| T6 | SLA Overdue Sweep | integration | integration | ✅ OK |
| T7 | Web SLA Badges & Reopen UI | unit | unit | ✅ OK |
| T8 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
