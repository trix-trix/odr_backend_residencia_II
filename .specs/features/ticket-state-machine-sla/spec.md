# Ticket State Machine and SLA Control Specification

## Problem Statement

`apps/api/src/modules/tickets/actions.ts` currently enforces a provisional demo-only state machine (`SUBMITTED -> (ROUTED) -> IN_SERVICE -> RESOLVED -> CLOSED`) that cannot handle negotiation (`IN_NEGOTIATION`), mediation return paths, or reopening resolved tickets, and the platform tracks no response or consumer-reply deadlines. Without a formal transition matrix and SLA tracking, staff cannot follow full ODR lifecycles or identify tickets approaching or breaching legal response deadlines.

## Goals

- [ ] Replace provisional ticket status checks with a pure, deterministic state-transition matrix covering all 7 `TicketStatus` values and actor authorization rules.
- [ ] Support `IN_NEGOTIATION` via `POST /api/tickets/:id/resolution-path` and reopening `RESOLVED -> IN_SERVICE` via `POST /api/tickets/:id/reopen`, keeping `CLOSED` irreversible.
- [ ] Persist and compute SLA timestamps (`firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`) and expose `slaStatus` (`ON_TRACK | DUE_TODAY | OVERDUE | MET`) in ticket contracts and staff queue UI.
- [ ] Provide a deterministic SLA expiration check (idempotent background/on-demand sweep) that appends `STATUS_CHANGED` / system SLA breach events without duplicating entries.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Per-company configurable SLA durations | Covered by Feature 8 (`company-branding` / company config); this feature uses the agreed 10-calendar-day default |
| Brazilian national/municipal holiday calendars | Confirmed rule uses calendar days (10 calendar days, Consumidor.gov.br standard) |
| Mediation lifecycle routes | Covered by Feature 1 (`mediation-agreements`); this feature aligns `IN_MEDIATION` transitions with Feature 1 |
| Denúncia-specific confidentiality routing | Covered by Feature 4 (`compliance-denunciations`) |
| Email/SMS SLA alerts | Covered by future notification channels; this feature uses existing in-app `notification` rows and UI badges |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Default SLA deadlines | 10 calendar days from `createdAt` for `firstResponseDueAt`; 10 calendar days from `resolvedAt` for `consumerReplyDueAt` | Confirmed by user (Consumidor.gov.br standard) | y |
| Reopening resolved tickets | `RESOLVED -> IN_SERVICE` allowed via `POST /api/tickets/:id/reopen` by the ticket's consumer or a supervisor (`TICKET_ASSIGN`); `CLOSED` is strictly terminal and irreversible | Confirmed by user; lets consumers contest an unsatisfactory resolution before closure | y |
| What counts as company's first response | First staff reply message (`POST /api/conversations/:id/messages` by `EMPLOYEE`) OR first resolution (`POST /api/tickets/:id/resolve`) sets `firstRespondedAt = now` if still null | Avoids penalizing companies that resolve directly without prior chat messages | y |
| `slaStatus` computation | `MET` if `firstRespondedAt !== null` (or ticket `RESOLVED`/`CLOSED`); `OVERDUE` if `now > firstResponseDueAt`; `DUE_TODAY` if `firstResponseDueAt - now <= 24h`; otherwise `ON_TRACK` | Clear, deterministic, timezone-independent 24h warning window for staff queues | y |
| Existing tickets migration backfill | Backfill `first_response_due_at = created_at + interval '10 days'` on existing rows and `first_responded_at = resolved_at` for already `RESOLVED`/`CLOSED` tickets | Required by `AGENTS.md` for `NOT NULL` columns on tables with existing rows | y |
| Re-routing and re-assignment during active work | Allowed while ticket is in `SUBMITTED`, `ROUTED`, `IN_SERVICE`, or `IN_NEGOTIATION`; blocked while `IN_MEDIATION`, `RESOLVED`, or `CLOSED` | Prevents breaking active mediation ownership while allowing triage/reassignment during negotiation | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | `ChooseResolutionPathRequest` (`path`, optional `note` <= 500) and `ReopenTicketRequest` (`reason` 1..500 chars) validated via `@residencia/contracts` Zod schemas. |
| Failure / partial-failure states | Every transition (`route`, `assign`, `resolution-path`, `resolve`, `reopen`, `close`) updates `ticket`, appends `ticket_event`, and inserts `notification` inside one `withCompany` transaction. |
| Idempotency / retry / duplicate handling | Re-running SLA breach sweep checks `slaBreachedAt IS NULL` so breach events and notifications are emitted at most once per ticket. |
| Auth boundaries & rate limits | `resolution-path`: assignee (`TICKET_RESPOND`) or supervisor (`TICKET_ASSIGN`). `reopen`: ticket consumer (`TICKET_REPLY`) or supervisor (`TICKET_ASSIGN`). Out-of-scope or cross-tenant IDs return `404`. |
| Concurrency / ordering | All status transitions use optimistic locking (`WHERE id = ... AND version = <read>`, returning `409` on race). |
| Data lifecycle / expiry | `firstResponseDueAt` set on creation; `consumerReplyDueAt` set on `RESOLVED` and cleared to `null` if reopened (`RESOLVED -> IN_SERVICE`). |
| Observability | Every transition appends a `ticket_event` (`RESOLUTION_PATH_CHOSEN`, `STATUS_CHANGED`, `RESOLVED`, `CLOSED`) with exact actor kind/id (`SYSTEM` with `actorId: null` for automatic SLA breach events). |
| External-dependency failure | N/A because state transitions and SLA calculations run purely against PostgreSQL and system clock. |
| State-transition integrity | Single source of truth in `modules/tickets/state-machine.ts` tested exhaustively across every `(fromStatus, action)` pair, plus DB `CHECK` constraints (`ticket_closed_has_timestamp`, `ticket_resolved_before_closed`). |

---

## User Stories

### P1: Formal Ticket State Machine & Resolution Path ⭐ MVP

**User Story**: As a staff member or consumer, I want ticket transitions to follow a strict, predictable ODR state machine including negotiation and reopening so that valid workflows never fail with unexpected 409 conflicts and invalid transitions are always rejected.

**Why P1**: Replaces the demo-only provisional state machine and unblocks negotiation, mediation, denúncias, surveys, and reports.

**Acceptance Criteria**:

1. The system SHALL define a pure transition matrix in `apps/api/src/modules/tickets/state-machine.ts` governing all 7 `TicketStatus` values (`SUBMITTED`, `ROUTED`, `IN_SERVICE`, `IN_NEGOTIATION`, `IN_MEDIATION`, `RESOLVED`, `CLOSED`) where `CLOSED` accepts zero outgoing transitions.
2. WHEN an assigned staff member (`TICKET_RESPOND`) or supervisor (`TICKET_ASSIGN`) sends `POST /api/tickets/:id/resolution-path` with `path: 'NEGOTIATION'` for a ticket in `IN_SERVICE` THEN the system SHALL transition `ticket.status` to `IN_NEGOTIATION`, set `resolutionPath = 'NEGOTIATION'`, append `RESOLUTION_PATH_CHOSEN`, notify the consumer, and return `200` with `TicketResponse`.
3. WHEN an authorized staff member sends `POST /api/tickets/:id/resolution-path` with `path: 'OTHER'` for a ticket in `IN_SERVICE` or `IN_NEGOTIATION` THEN the system SHALL set `resolutionPath = 'OTHER'`, keep `ticket.status = 'IN_SERVICE'`, append `RESOLUTION_PATH_CHOSEN`, and return `200` with `TicketResponse`.
4. IF `POST /api/tickets/:id/resolution-path` is called with `path: 'MEDIATION'` THEN the system SHALL direct callers to the mediation flow or transition consistently without leaving an orphaned `IN_MEDIATION` state without a mediation record (returning `409 Conflict` if called directly instead of `POST /api/tickets/:id/mediations`).
5. WHEN the ticket's consumer (`TICKET_REPLY`) or a supervisor (`TICKET_ASSIGN`) sends `POST /api/tickets/:id/reopen` with a non-empty `reason` (1..500 chars) for a ticket in `RESOLVED` status THEN the system SHALL transition `ticket.status` to `IN_SERVICE`, clear `resolvedAt = null` and `consumerReplyDueAt = null`, append a `STATUS_CHANGED` event with `reason`, notify the other party, and return `200` with `TicketResponse`.
6. WHILE a ticket is in `IN_NEGOTIATION`, WHEN a supervisor sends `POST /api/tickets/:id/route` or `POST /api/tickets/:id/assign` THEN the system SHALL allow re-routing or re-assignment while preserving `IN_NEGOTIATION` status.

**Independent Test**: Run unit tests for every `(status, action)` combination in `state-machine.ts`, then exercise `SUBMITTED -> ROUTED -> IN_SERVICE -> IN_NEGOTIATION -> RESOLVED -> (reopen) IN_SERVICE -> RESOLVED -> CLOSED` via HTTP integration tests.

---

### P1: SLA Deadlines Persistence & Calculation ⭐ MVP

**User Story**: As a manager or mediator, I want every ticket to carry deterministic first-response and consumer-reply SLA deadlines so that I can prioritize overdue cases and track compliance.

**Why P1**: Legal ODR compliance depends on tracking the 10-day response window from submission and 10-day reply window after resolution.

**Acceptance Criteria**:

1. WHEN a consumer submits a ticket via `POST /api/tickets` THEN the system SHALL set `firstResponseDueAt = createdAt + 10 days` and `firstRespondedAt = null` in the same transaction.
2. WHEN an employee sends the first reply message on a ticket's conversation (`POST /api/conversations/:id/messages`) OR resolves the ticket (`POST /api/tickets/:id/resolve`) while `firstRespondedAt` is null THEN the system SHALL set `firstRespondedAt = now` atomically.
3. WHEN a ticket transitions to `RESOLVED` THEN the system SHALL set `consumerReplyDueAt = resolvedAt + 10 days`.
4. The system SHALL return `firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`, and computed `slaStatus` (`ON_TRACK | DUE_TODAY | OVERDUE | MET`) on every `TicketSummary` and `TicketResponse`.
5. WHEN the SLA breach check runs (`checkOverdueTicketSlas`) for tickets where `firstRespondedAt IS NULL`, `slaBreachedAt IS NULL`, `status NOT IN ('RESOLVED', 'CLOSED')`, and `firstResponseDueAt < now` THEN the system SHALL set `slaBreachedAt = now`, append a `SYSTEM` `STATUS_CHANGED` event (`actorId: null`), and notify the assignee (if assigned) idempotently.

**Independent Test**: Create a ticket, verify `firstResponseDueAt = createdAt + 10d` and `slaStatus = 'ON_TRACK'`; backdate `firstResponseDueAt` in DB test helper, verify `slaStatus = 'OVERDUE'`, run `checkOverdueTicketSlas` twice and assert exactly one system event is appended.

---

### P2: Visual SLA Badges in Staff Ticket Queues

**User Story**: As a mediator or manager viewing the staff ticket list, I want clear visual SLA badges ("Dentro do prazo", "Vence hoje", "Atrasado", "Respondido") on each ticket row so that I can immediately spot urgent cases.

**Why P2**: Surfaces the SLA data in the existing web UI (`apps/web/src/features/tickets/`).

**Acceptance Criteria**:

1. WHEN the staff ticket list renders tickets with `slaStatus` THEN the UI SHALL display a distinct accessible badge for `ON_TRACK`, `DUE_TODAY`, `OVERDUE`, and `MET`.
2. WHEN `slaStatus` is `OVERDUE` THEN the badge SHALL use destructive/high-contrast styling and include readable text ("Atrasado") without relying on color alone.
3. WHEN the ticket detail page renders a `RESOLVED` ticket for the consumer or a supervisor (`TICKET_ASSIGN`) THEN the UI SHALL offer a "Reabrir chamado" action that calls `POST /api/tickets/:id/reopen`.

**Independent Test**: Render the staff ticket list and detail components in Vitest/Testing Library with tickets in each `slaStatus` and verify badges and reopen action behavior.

---

## Edge Cases

- IF any action (`route`, `assign`, `priority`, `resolution-path`, `resolve`, `reopen`, `close`) is called on a `CLOSED` ticket THEN the system SHALL return `409 Conflict`.
- IF `POST /api/tickets/:id/reopen` is called on a ticket not in `RESOLVED` status THEN the system SHALL return `409 Conflict`.
- IF a non-owner consumer or a mediator without `TICKET_ASSIGN` calls `POST /api/tickets/:id/reopen` THEN the system SHALL return `404 Not Found` (if unreadable) or `403 Forbidden` (if readable without permission).
- IF `POST /api/tickets/:id/route` or `POST /api/tickets/:id/assign` is called while `ticket.status === 'IN_MEDIATION'` THEN the system SHALL return `409 Conflict`.
- IF `POST /api/tickets/:id/resolve` is called while `ticket.status` is `SUBMITTED` or `ROUTED` (unassigned) THEN the system SHALL return `409 Conflict`.
- WHEN a ticket is reopened (`RESOLVED -> IN_SERVICE`) and resolved a second time THEN `firstRespondedAt` SHALL keep its original first-response timestamp and `consumerReplyDueAt` SHALL be recalculated from the new `resolvedAt`.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| SLA-01 | P1: Formal Ticket State Machine (Pure Matrix & Unit Tests) | Design | Pending |
| SLA-02 | P1: Formal Ticket State Machine (`resolution-path` & `reopen` Endpoints) | Design | Pending |
| SLA-03 | P1: SLA Deadlines Persistence (Schema, Migration & Backfill) | Design | Pending |
| SLA-04 | P1: SLA Deadlines Calculation (Contracts, Submit, First Response, Resolve) | Design | Pending |
| SLA-05 | P1: SLA Breach Sweep (`checkOverdueTicketSlas`) | Design | Pending |
| SLA-06 | P2: Visual SLA Badges & Reopen Action in Web UI | Design | Pending |

**Coverage:** 6 total, 6 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] Pure state machine covers 100% of `(TicketStatus, Action)` combinations with unit tests and replaces provisional arrays in `actions.ts`.
- [ ] All ticket responses carry `firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`, and `slaStatus`.
- [ ] Existing migration + backfill runs cleanly on databases with existing tickets.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
