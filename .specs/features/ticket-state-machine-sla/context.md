# Ticket State Machine and SLA Control Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/ticket-state-machine-sla/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Replace the provisional demo state machine in `apps/api/src/modules/tickets/actions.ts` with a formal, exhaustively tested ODR state machine (including `IN_NEGOTIATION` and `RESOLVED -> IN_SERVICE` reopening), persist and compute 10-calendar-day SLA deadlines (`firstResponseDueAt`, `firstRespondedAt`, `consumerReplyDueAt`, `slaStatus`), add an idempotent SLA breach sweep, and render SLA badges + reopen control in `apps/web`.

---

## Implementation Decisions

### SLA Deadlines
- Default first-response SLA: **10 calendar days** from `ticket.createdAt` (Consumidor.gov.br standard).
- Default consumer-reply SLA: **10 calendar days** from `ticket.resolvedAt`.
- `slaStatus` values: `MET` (responded or resolved/closed), `OVERDUE` (`now > firstResponseDueAt`), `DUE_TODAY` (within 24h of deadline), `ON_TRACK` (> 24h remaining).

### Reopening Policy
- `RESOLVED -> IN_SERVICE` is permitted via `POST /api/tickets/:id/reopen` with a mandatory `reason` (1..500 chars) by either the ticket's consumer (`TICKET_REPLY`) or a supervisor (`TICKET_ASSIGN`).
- `CLOSED` is strictly terminal and irreversible.
- Reopening clears `resolvedAt` and `consumerReplyDueAt`, while preserving `firstRespondedAt`.

### Agent's Discretion
- Exact badge colors/variants using existing shadcn `Badge` tokens in `apps/web`.
- Pure helper decomposition for `computeSlaStatus(ticket, now)` and `canTransition(from, action)`.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- Existing provisional actions: `apps/api/src/modules/tickets/actions.ts`
- Existing ticket contracts: `packages/contracts/src/tickets.ts`
- Existing ticket enums: `packages/contracts/src/enums.ts`

---

## Deferred Ideas

- Configurable SLA days per company or per category (deferred to Feature 8 `company-branding`).
- Automatic ticket closure after `consumerReplyDueAt` expires without response (deferred until satisfaction survey optionality is finalized in Feature 5).
