# Ticket State Machine and SLA Control Design

**Spec**: `.specs/features/ticket-state-machine-sla/spec.md`
**Status**: Approved

---

## Architecture Overview

Extract all ticket status transition rules into a pure, dependency-free module `apps/api/src/modules/tickets/state-machine.ts` and all SLA deadline/status calculations into `apps/api/src/modules/tickets/sla.ts`. Extend the `ticket` table with 4 nullable/non-null timestamp columns (with SQL backfill for existing rows), expose them via `@residencia/contracts`, wire `firstRespondedAt` into conversations and resolve actions, add `resolution-path` and `reopen` routes, and render SLA badges + reopen UI in `apps/web`.

```mermaid
flowchart TD
    Contracts["packages/contracts (SlaStatus, ReopenTicketRequest, TicketSummary)"] --> API["apps/api/src/modules/tickets/"]
    Contracts --> Web["apps/web/src/features/tickets/"]
    API --> SM["state-machine.ts (pure transition matrix)"]
    API --> SLA["sla.ts (computeSlaStatus, addCalendarDays, checkOverdueTicketSlas)"]
    API --> Actions["actions.ts (route, assign, priority, resolution-path, resolve, reopen, close)"]
    Conv["modules/conversations/routes.ts"] --> SLA
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `ChooseResolutionPathRequest` | `packages/contracts/src/tickets.ts:140` | Already defined in contracts; wire directly to `POST /api/tickets/:id/resolution-path` |
| `act()` optimistic-lock helper | `apps/api/src/modules/tickets/actions.ts:66` | Reuse for `resolution-path` and `reopen` (allow `actorKind` parameter for consumer reopen) |
| `queryTickets` & `response` | `apps/api/src/modules/tickets/routes.ts:41` | Compute `slaStatus` and serialize the new SLA timestamp fields in one single place |
| `conversationRoutes` | `apps/api/src/modules/conversations/routes.ts:259` | Set `ticket.firstRespondedAt = now` when an `EMPLOYEE` posts and `firstRespondedAt IS NULL` |
| Background sweep pattern | `apps/api/src/modules/attachments/maintenance.ts` | Follow the same owner-connection / `withCompany` pattern for `checkOverdueTicketSlas` |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/enums.ts` & `tickets.ts` | Add `SlaStatus` enum, `ReopenTicketRequest`, and SLA fields to `TicketSummary`/`TicketResponse` |
| `apps/api/src/db/schema.ts` + Drizzle migration | Add `first_response_due_at`, `first_responded_at`, `consumer_reply_due_at`, `sla_breached_at` to `ticket` with backfill |
| `apps/web/src/features/tickets/` | Add `SlaBadge` component to staff list and `ReopenTicketDialog` / button to resolved ticket detail |

---

## Components

### State Machine (`state-machine.ts`)
- **Purpose**: Pure transition table validating `(fromStatus, action)` and computing `nextStatus`.
- **Location**: `apps/api/src/modules/tickets/state-machine.ts`
- **Interfaces**:
  - `TicketAction = 'ROUTE' | 'ASSIGN' | 'PRIORITIZE' | 'START_NEGOTIATION' | 'CHOOSE_OTHER_PATH' | 'RESOLVE' | 'REOPEN' | 'CLOSE'`
  - `assertTransitionAllowed(currentStatus: TicketStatus, action: TicketAction): void` (throws `409 Conflict` when invalid)
  - `nextStatusFor(currentStatus: TicketStatus, action: TicketAction): TicketStatus`
- **Dependencies**: `@residencia/contracts`, `@fastify/sensible`.
- **Reuses**: `TicketStatus` enum.

### SLA Engine (`sla.ts`)
- **Purpose**: Compute deadlines, derive `SlaStatus`, and run idempotent overdue sweep.
- **Location**: `apps/api/src/modules/tickets/sla.ts`
- **Interfaces**:
  - `DEFAULT_FIRST_RESPONSE_DAYS = 10`
  - `DEFAULT_CONSUMER_REPLY_DAYS = 10`
  - `addCalendarDays(from: Date, days: number): Date`
  - `computeSlaStatus(ticket: Pick<Ticket, 'status' | 'firstResponseDueAt' | 'firstRespondedAt'>, now?: Date): SlaStatus`
  - `checkOverdueTicketSlas(db: Database, now?: Date): Promise<number>`
- **Dependencies**: `db`, `schema`, `@residencia/contracts`.
- **Reuses**: `ticket`, `ticketEvent`, `notification` tables.

### Ticket Actions Extension (`actions.ts`)
- **Purpose**: Replace provisional `OPEN`/`IN_WORK` arrays with `assertTransitionAllowed`, add `POST /api/tickets/:id/resolution-path` and `POST /api/tickets/:id/reopen`, and maintain `firstRespondedAt` / `consumerReplyDueAt`.
- **Location**: `apps/api/src/modules/tickets/actions.ts`
- **Dependencies**: `state-machine.ts`, `sla.ts`.
- **Reuses**: `act()`, `readable()`, `response()`.

### Web SLA Badge & Reopen Control
- **Purpose**: Display accessible SLA status badges in staff queues and expose reopen flow on resolved tickets.
- **Location**: `apps/web/src/features/tickets/components/sla-badge.tsx` and existing ticket list/detail views.
- **Dependencies**: `@residencia/contracts`, shadcn `Badge`/`Button`.
- **Reuses**: Existing `apps/web/src/features/tickets/api.ts` and TanStack Query mutations.

---

## Data Models

### `ticket` table additions (`apps/api/src/db/schema.ts`)

```typescript
firstResponseDueAt: timestamptz('first_response_due_at').notNull(),
firstRespondedAt: timestamptz('first_responded_at'),
consumerReplyDueAt: timestamptz('consumer_reply_due_at'),
slaBreachedAt: timestamptz('sla_breached_at'),
```

**Migration backfill rule**:
1. Add nullable `first_response_due_at`, `first_responded_at`, `consumer_reply_due_at`, `sla_breached_at`.
2. `UPDATE ticket SET first_response_due_at = created_at + INTERVAL '10 days' WHERE first_response_due_at IS NULL;`
3. `UPDATE ticket SET first_responded_at = resolved_at WHERE first_responded_at IS NULL AND resolved_at IS NOT NULL;`
4. `ALTER TABLE ticket ALTER COLUMN first_response_due_at SET NOT NULL;`
5. Add index `ticket_sla_overdue_index` on `(company_id, first_response_due_at)` where `first_responded_at IS NULL AND sla_breached_at IS NULL`.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Invalid state transition (e.g., action on `CLOSED`, reopen on `IN_SERVICE`, route on `IN_MEDIATION`) | `httpErrors.conflict('...')` (`409`) | Clear conflict message; no partial state mutation |
| `resolution-path` with `path: 'MEDIATION'` | `httpErrors.conflict('Use /api/tickets/:id/mediations to forward to mediation')` (`409`) | Prevents orphaned `IN_MEDIATION` tickets without a `mediation` row |
| Unauthorized reopen attempt | `404` if ticket unreadable; `403` if readable without permission | Uniform security boundary |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| Adding `firstResponseDueAt` (`NOT NULL`) breaks existing test fixtures inserting directly into `ticket` | `apps/api/test/persistence.integration.test.ts` and test helpers | Existing DB-level inserts fail without the new column | Update shared test helpers (`apps/api/test/support/`) in the migration task and run full API test suite |
| `TicketSummary` contract additions affect web test fixtures mocking `TicketSummary` | `apps/web/src/features/tickets/*.test.tsx` | TypeScript/Zod parse failures in existing web unit tests | Update web test fixtures alongside the contract change |
| `act()` in `actions.ts` hardcodes `actorKind: 'EMPLOYEE'` | `apps/api/src/modules/tickets/actions.ts:90` | Consumer `reopen` would fail DB CHECK `ticket_event_actor_id_matches_kind` or log wrong actor kind | Pass `actorKind: account.kind` in `act()` so consumer reopens record `actorKind: 'CONSUMER'` |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Calendar days vs. business days | 10 calendar days (`addCalendarDays`) | Matches Consumidor.gov.br legal standard and avoids unmaintained holiday tables |
| `slaStatus` computed on read vs. stored | Computed dynamically from `(firstResponseDueAt, firstRespondedAt, status, now)` in `response()` | Never drifts stale as time passes (`ON_TRACK` -> `DUE_TODAY` -> `OVERDUE` automatically) |
| `slaBreachedAt` column | Stored timestamp set by `checkOverdueTicketSlas` | Guarantees idempotent single-emission of breach events/notifications |
