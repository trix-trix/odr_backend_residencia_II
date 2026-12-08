# Mediation and Agreements Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/mediation-agreements/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deliver the complete backend module, PostgreSQL schema/RLS migrations, conversation integration, and contract verification for mediation and settlement agreements (`GET/POST /api/mediations`, `/api/tickets/:id/mediations`, `/api/mediations/:id/{accept,refuse,close}`, `/api/tickets/:id/agreements`, `/api/agreements/:id/accept`, `/api/tickets/:id/no-agreement`), connecting cleanly to the existing `@residencia/contracts` schemas and `apps/web/src/features/mediation/` UI.

---

## Implementation Decisions

### Parent Ticket Status Synchronization
- Accepting a forwarded mediation moves `ticket.status` to `IN_MEDIATION`, sets `ticket.assigneeId = account.id`, and opens (or reuses) the `MEDIATION` conversation.
- An agreement becoming `EFFECTIVE` or closing a mediation with `outcome: 'AGREEMENT'` moves `ticket.status` to `RESOLVED` with `resolutionPath = 'MEDIATION'` and `resolvedAt = now`.
- Refusing a mediation, closing a mediation with `outcome: 'NO_AGREEMENT'`, or recording `POST /api/tickets/:id/no-agreement` returns `ticket.status` to `IN_SERVICE` so staff can continue handling or re-forward the case.

### Agreement Parties and Acceptance Model
- When a mediator drafts an agreement (`POST /api/tickets/:id/agreements`), `COMPANY` acceptance is automatically recorded as `accepted: true` at creation time.
- `CONSUMER` acceptance starts as `accepted: null`. Only the ticket's consumer answers via `POST /api/agreements/:id/accept` using the exact `termsHash` (SHA-256 of `terms`).
- Consumer accepting (`accepted: true`) makes the agreement `EFFECTIVE`; consumer refusing (`accepted: false`) transitions it to `EXPIRED` and returns any `AGREEMENT_PENDING` mediation to `IN_PROGRESS`.

### Concurrency and Re-forwarding
- At most one active mediation (`FORWARDED`, `IN_PROGRESS`, `AGREEMENT_PENDING`) may exist per ticket at a time, enforced by a partial unique index and service checks.
- After `REFUSED` or `CLOSED` (without agreement), a ticket may be forwarded to mediation again.

### Agent's Discretion
- Internal file decomposition inside `apps/api/src/modules/mediation/` (keeping plain functions, no service classes, matching `modules/tickets/`).
- Notification wording in Portuguese following the concise, detail-free pattern in `modules/tickets/actions.ts`.

### Declined / Undiscussed Gray Areas → Assumptions
- Agreement expiration without background job: checked lazily on read and enforced strictly on write (`409 Conflict` when `now > acceptanceDeadlineAt`). Logged in `spec.md` Assumptions & Open Questions.

---

## Specific References

- Existing contracts: `packages/contracts/src/mediation.ts`
- Existing frontend client & panels: `apps/web/src/features/mediation/api.ts`, `mediation-panel.tsx`, `agreement-panel.tsx`
- Existing ticket actions and RLS patterns: `apps/api/src/modules/tickets/actions.ts`, `apps/api/src/modules/tickets/access.ts`, `apps/api/drizzle/0006_notification_rls.sql`

---

## Deferred Ideas

- Scheduled background worker to automatically expire overdue agreements and emit `NO_AGREEMENT_RECORDED` (`isAutomatic: true`) — deferred to Feature 2 (`ticket-state-machine-sla`).
- Multi-party explicit company/collaborator countersignature flow in the UI — not needed for current ODR flow.
