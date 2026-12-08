# Mediation and Agreements Specification

## Problem Statement

The frontend (`apps/web/src/features/mediation/`) already renders mediation and agreement panels and issues requests to 10 REST endpoints typed against `@residencia/contracts`, but the API has no persistence tables, domain logic, or routes for mediation and agreements. Without this module, staff cannot forward tickets to mediation, mediators cannot accept/refuse/close cases, and consumers cannot review and formally accept or reject settlement agreements.

## Goals

- [ ] Persist mediations, agreements, and per-party acceptances in PostgreSQL with full multi-tenant isolation (`company_id`, composite FKs, optimistic locking, and `company_isolation` RLS).
- [ ] Implement all 10 mediation and agreement REST endpoints matching `@residencia/contracts` and `apps/web/src/features/mediation/api.ts`.
- [ ] Synchronize mediation lifecycle transitions with `ticket.status`, `ticket.assigneeId`, `conversation` (`MEDIATION`), `ticket_event`, and `notification` in atomic transactions.
- [ ] Pass full API integration tests (happy paths, authorization boundaries, concurrency/versioning, RLS isolation, and edge cases) with zero regressions in existing API and web test suites.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Full ticket state machine & SLA deadlines | Covered by Feature 2 (`ticket-state-machine-sla`); this feature only adds the mediation transitions needed for its own lifecycle |
| Background cron job for automatic agreement expiration | Agreements check `acceptanceDeadlineAt` on read/write (returning `EXPIRED` / `409`); scheduled background sweeps belong to SLA/jobs |
| Multi-party company countersignature UI | Per product decision, `COMPANY` acceptance is recorded implicitly when the mediator drafts the agreement; only `CONSUMER` answers explicitly |
| Satisfaction survey after resolution | Covered by Feature 5 (`satisfaction-survey`) |
| Real-time WebSocket message delivery | Conversations continue using existing HTTP polling |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Persistence model | Dedicated `mediation`, `agreement`, and `agreement_acceptance` tables with `company_id`, composite FKs, `version`, and RLS | `MediationResponse` and `AgreementResponse` carry status, deadlines, terms, `termsHash`, and per-party acceptances that cannot be modeled cleanly as bare `ticket_event` rows | y |
| Parent ticket status on mediation outcome | Effective agreement or close with `AGREEMENT` moves ticket to `RESOLVED` (`resolutionPath = 'MEDIATION'`); refusal or `NO_AGREEMENT` returns ticket to `IN_SERVICE` | Confirmed by user; keeps ODR workflow moving without leaving tickets stranded in `IN_MEDIATION` | y |
| Required agreement parties | `COMPANY` is recorded as `accepted: true` at creation time; `CONSUMER` acceptance transitions agreement from `PENDING` to `EFFECTIVE` | Confirmed by user; 100% compatible with existing `AgreementPanel` UI | y |
| Active mediation concurrency per ticket | At most one active mediation (`FORWARDED`, `IN_PROGRESS`, or `AGREEMENT_PENDING`) per ticket at a time; re-forwarding is allowed after `REFUSED` or `CLOSED` (without agreement) | Prevents conflicting parallel mediations on the same case while allowing retry after refusal or no-agreement | y |
| Mediator queue visibility & claiming | Any employee holding `MEDIATION_CONDUCT` within ticket scope (`canReadTicket`) sees `FORWARDED` mediations in `GET /api/mediations` and may accept or refuse; accepting sets `mediatorId = account.id`, `ticket.assigneeId = account.id`, `ticket.status = 'IN_MEDIATION'`, and opens the `MEDIATION` conversation | Aligns with single-cargo mediator model in `AGENTS.md` and avoids inventing a separate assignment step | y |
| Agreement expiration handling | If `now > acceptanceDeadlineAt` when an agreement is answered (or listed while `PENDING`), the system treats it as `EXPIRED` and refuses acceptance with `409` | Enforces deadline integrity deterministically without requiring a background scheduler in this feature | y |
| `MEDIATION` conversation write access | Consumers (`TICKET_REPLY`), the mediation's `mediatorId` (`MEDIATION_CONDUCT` or `TICKET_RESPOND`), and supervisors (`TICKET_ASSIGN`) may post while the `MEDIATION` conversation is open | Extends existing `conversationRoutes` without breaking `ATTENDANCE` conversation rules | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | All 10 routes validate params, query, and body strictly with `@residencia/contracts` Zod schemas (`note` <= 500, `justification` 1..1000, `terms` 1..5000, `termsHash` 64 hex chars, `acceptanceDeadlineAt` ISO datetime in the future). |
| Failure / partial-failure states | Every state-changing action (forwarding, accepting, refusing, closing, creating/answering agreement, recording no-agreement) updates mediation/agreement, ticket, conversation, `ticket_event`, and `notification` inside a single `withCompany` transaction so any failure rolls back atomically. |
| Idempotency / retry / duplicate handling | Duplicate active mediation forwarding, double acceptance/refusal, or re-answering an already answered agreement returns `409 Conflict`; `conversation` creation uses `onConflictDoNothing` on `(ticket_id, type)`. |
| Auth boundaries & rate limits | All routes require authenticated session + `X-Company` + CSRF on POST. Permissions enforced server-side: `MEDIATION_CONDUCT` (list/accept/refuse/close), `MEDIATION_FORMALIZE` (create agreement / record no-agreement), `TICKET_RESPOND` or `TICKET_ASSIGN` (forward), consumer ownership (`TICKET_VIEW_OWN`) for answering agreements. Unreadable tickets/mediations/agreements return `404` to avoid disclosing existence. Standard session/CSRF rate limits apply. |
| Concurrency / ordering | Optimistic locking via `version` on `ticket`, `mediation`, and `agreement` (`UPDATE ... WHERE version = <read>`, returning `409` on mismatch), plus a partial unique index on `mediation (company_id, ticket_id)` where status is active (`FORWARDED`, `IN_PROGRESS`, `AGREEMENT_PENDING`). |
| Data lifecycle / expiry | Agreements carry `acceptanceDeadlineAt`; expired `PENDING` agreements cannot be accepted (`409`). Closing a mediation sets `closedAt` on the mediation and its `MEDIATION` conversation. Records are append-only/historical and never hard-deleted. |
| Observability | Every lifecycle transition appends an immutable `ticket_event` (`RESOLUTION_PATH_CHOSEN`, `MEDIATION_ACCEPTED`, `MEDIATION_REFUSED`, `AGREEMENT_RECORDED`, `NO_AGREEMENT_RECORDED`, `RESULT_FORMALISED`, `RESOLVED`) with `actorKind`, `actorId`, and `occurredAt`. Database errors pass through existing `errors` plugin without logging parameters. |
| External-dependency failure | N/A because mediation and agreements interact only with local PostgreSQL via `withCompany` (no external HTTP/third-party calls). |
| State-transition integrity | Strict transition guards in `modules/mediation/service.ts` plus PostgreSQL `CHECK` constraints on status enums, timestamps (`closed_at >= started_at`), `terms_hash` format, and refusal justification presence. |

---

## User Stories

### P1: Forward Ticket and Conduct Mediation Lifecycle ⭐ MVP

**User Story**: As a staff member or mediator, I want to forward an open ticket to mediation, list mediation cases in my scope, accept or refuse a forwarded mediation, and close an active mediation so that dispute mediation runs end-to-end with full audit trail.

**Why P1**: Core mediation workflow required by the existing `MediationPanel` and mediator queue.

**Acceptance Criteria**:

1. WHEN an authorized staff member (`TICKET_RESPOND` as assignee, or `TICKET_ASSIGN` within scope) sends `POST /api/tickets/:id/mediations` for a ticket in `IN_SERVICE` or `IN_NEGOTIATION` with no active mediation THEN the system SHALL create a `mediation` row with status `FORWARDED`, append a `RESOLUTION_PATH_CHOSEN` event, notify the consumer, and return `201` with `MediationResponse`.
2. WHEN a staff member with `MEDIATION_CONDUCT` sends `GET /api/mediations` (with optional `status`, `page`, `pageSize`) THEN the system SHALL return `200` with a paginated `MediationPage` restricted to tickets readable by `readableTicketsCondition(account)` inside the request company.
3. WHEN an authenticated user who can read the ticket sends `GET /api/tickets/:id/mediations` THEN the system SHALL return `200` with a `MediationList` ordered newest-first for that ticket.
4. WHEN a staff member with `MEDIATION_CONDUCT` within ticket scope sends `POST /api/mediations/:id/accept` for a `FORWARDED` mediation THEN the system SHALL atomically transition the mediation to `IN_PROGRESS` (`mediatorId = account.id`, `startedAt = now`), open or reuse the ticket's `MEDIATION` conversation, set `ticket.assigneeId = account.id` and `ticket.status = 'IN_MEDIATION'`, append a `MEDIATION_ACCEPTED` event, notify the consumer, and return `200` with `MediationResponse`.
5. WHEN a staff member with `MEDIATION_CONDUCT` within ticket scope sends `POST /api/mediations/:id/refuse` with a non-empty `justification` (1..1000 chars) for a `FORWARDED` mediation THEN the system SHALL transition the mediation to `REFUSED` (`refusalJustification`, `closedAt = now`), ensure `ticket.status` returns to `IN_SERVICE`, append a `MEDIATION_REFUSED` event, notify the consumer, and return `200` with `MediationResponse`.
6. WHEN a staff member with `MEDIATION_CONDUCT` (the assigned `mediatorId` or supervisor with `TICKET_ASSIGN`) sends `POST /api/mediations/:id/close` with `outcome` (`AGREEMENT` or `NO_AGREEMENT`) for a mediation in `IN_PROGRESS` or `AGREEMENT_PENDING` THEN the system SHALL transition the mediation to `CLOSED` (`closedAt = now`), close the `MEDIATION` conversation, update the parent ticket (`RESOLVED` with `resolutionPath = 'MEDIATION'` and `resolvedAt = now` for `AGREEMENT`; `IN_SERVICE` for `NO_AGREEMENT`), append `RESULT_FORMALISED` (and `RESOLVED` if `AGREEMENT`) or `NO_AGREEMENT_RECORDED`, notify the consumer, and return `200` with `MediationResponse`.
7. The system SHALL isolate all `mediation` rows by `company_id` via composite foreign keys and PostgreSQL RLS policy `company_isolation` for role `residencia_app`.

**Independent Test**: Forward a ticket via `POST /api/tickets/:id/mediations`, list it via `GET /api/mediations`, accept it via `POST /api/mediations/:id/accept`, verify `ticket.status === 'IN_MEDIATION'` and `MEDIATION` conversation exists, then close it and verify events and final ticket status.

---

### P1: Draft, Formalize, and Answer Settlement Agreements ⭐ MVP

**User Story**: As a mediator and a consumer, I want the mediator to draft a settlement agreement with a SHA-256 terms hash and deadline, and the consumer to accept or reject the exact terms shown (or the mediator to record absence of agreement), so that formal resolution is cryptographically bound to the agreed text.

**Why P1**: Required by `AgreementPanel` to complete mediation with a legally traceable agreement or formal no-agreement outcome.

**Acceptance Criteria**:

1. WHEN a staff member with `MEDIATION_FORMALIZE` within ticket scope sends `POST /api/tickets/:id/agreements` with valid `terms` (1..5000 chars) and a future `acceptanceDeadlineAt` for a ticket in `IN_SERVICE`, `IN_NEGOTIATION`, or `IN_MEDIATION` THEN the system SHALL compute `termsHash = sha256(terms)`, create an `agreement` with status `PENDING` and `agreement_acceptance` rows (`COMPANY` accepted at `now`, `CONSUMER` pending `null`), move any `IN_PROGRESS` mediation on that ticket to `AGREEMENT_PENDING`, append `AGREEMENT_RECORDED`, notify the consumer, and return `201` with `AgreementResponse`.
2. WHEN an authenticated user who can read the ticket sends `GET /api/tickets/:id/agreements` THEN the system SHALL return `200` with an array of `AgreementResponse` ordered newest-first, reporting status `EXPIRED` for any `PENDING` agreement whose `acceptanceDeadlineAt < now`.
3. WHEN the ticket's consumer sends `POST /api/agreements/:id/accept` with `accepted: true` and a `termsHash` matching the persisted `agreement.termsHash` before `acceptanceDeadlineAt` THEN the system SHALL record the consumer's acceptance, transition the agreement to `EFFECTIVE` (`effectiveAt = now`), close any active mediation on the ticket as `CLOSED` (closing the `MEDIATION` conversation), transition the ticket to `RESOLVED` (`resolutionPath = 'MEDIATION'`, `resolvedAt = now`), append `RESULT_FORMALISED` and `RESOLVED`, notify the mediator/assignee, and return `200` with `AcceptAgreementResponse` (`agreementStatus: 'EFFECTIVE'`, `pendingParties: []`).
4. WHEN the ticket's consumer sends `POST /api/agreements/:id/accept` with `accepted: false` and a matching `termsHash` before `acceptanceDeadlineAt` THEN the system SHALL record `accepted: false`, transition the agreement to `EXPIRED`, return any `AGREEMENT_PENDING` mediation to `IN_PROGRESS`, append `NO_AGREEMENT_RECORDED`, notify the mediator/assignee, and return `200` with `AcceptAgreementResponse` (`agreementStatus: 'EXPIRED'`).
5. WHEN a staff member with `MEDIATION_FORMALIZE` within ticket scope sends `POST /api/tickets/:id/no-agreement` with a valid `NoAgreementReason` THEN the system SHALL close any active mediation on the ticket as `CLOSED` (and close the `MEDIATION` conversation), return the ticket to `IN_SERVICE`, append `NO_AGREEMENT_RECORDED`, notify the consumer, and return `201` with `NoAgreementResponse` (`isAutomatic: false`).
6. The system SHALL isolate all `agreement` and `agreement_acceptance` rows by `company_id` via composite foreign keys and PostgreSQL RLS policy `company_isolation`.

**Independent Test**: Draft an agreement with `POST /api/tickets/:id/agreements`, fetch it as the consumer with `GET /api/tickets/:id/agreements`, submit `POST /api/agreements/:id/accept` with matching `termsHash`, and verify agreement becomes `EFFECTIVE` and ticket becomes `RESOLVED`.

---

### P2: Mediation Conversation Participation & Web Alignment

**User Story**: As a consumer or mediator, I want to exchange messages in the dedicated `MEDIATION` conversation while mediation is active and verify the existing web panels work cleanly against the live API contracts.

**Why P2**: Ensures the `MEDIATION` conversation opened on acceptance works seamlessly with `modules/conversations/routes.ts` and the existing `apps/web/src/features/mediation/` UI.

**Acceptance Criteria**:

1. WHILE a ticket has an open `MEDIATION` conversation, WHEN the ticket's consumer, the mediation's `mediatorId`, or a supervisor with `TICKET_ASSIGN` sends `POST /api/conversations/:id/messages` THEN the system SHALL accept the message and return `201` with `MessageResponse`.
2. WHILE a `MEDIATION` conversation is closed (`closedAt !== null`), IF any user sends `POST /api/conversations/:id/messages` THEN the system SHALL reject the request with `409 Conflict`.
3. WHEN `apps/web` builds and runs its existing mediation test suite against `@residencia/contracts` THEN all web mediation tests SHALL pass without contract mismatches.

**Independent Test**: Accept a mediation, post messages from both mediator and consumer to the returned `conversationId`, close the mediation, and verify subsequent message posts return `409`.

---

## Edge Cases

- IF a caller requests a ticket, mediation, or agreement belonging to another company or outside `canReadTicket` scope THEN the system SHALL return `404 Not Found` without disclosing existence.
- IF a consumer attempts to call staff-only mediation routes (`GET /api/mediations`, `POST .../mediations`, `.../accept` on mediation, `.../refuse`, `.../close`, `POST .../agreements`, `POST .../no-agreement`) THEN the system SHALL return `403 Forbidden`.
- IF a staff member attempts to call `POST /api/agreements/:id/accept` (consumer-only acceptance) THEN the system SHALL return `403 Forbidden`.
- IF `POST /api/tickets/:id/mediations` is called on a `CLOSED` or `RESOLVED` ticket, or on a ticket that already has an active mediation (`FORWARDED`, `IN_PROGRESS`, `AGREEMENT_PENDING`) THEN the system SHALL return `409 Conflict`.
- IF `POST /api/mediations/:id/accept` or `POST /api/mediations/:id/refuse` is called on a mediation not in `FORWARDED` status THEN the system SHALL return `409 Conflict`.
- IF `POST /api/mediations/:id/close` is called with `outcome: 'AGREEMENT'` when no `EFFECTIVE` agreement exists for that ticket THEN the system SHALL return `409 Conflict`.
- IF `POST /api/agreements/:id/accept` is called with a `termsHash` that does not match `agreement.termsHash` THEN the system SHALL return `409 Conflict`.
- IF `POST /api/agreements/:id/accept` is called after `acceptanceDeadlineAt` or on a non-`PENDING` agreement THEN the system SHALL return `409 Conflict`.
- IF `POST /api/tickets/:id/agreements` is called with `acceptanceDeadlineAt` in the past or with a `mediationId` that does not belong to that ticket THEN the system SHALL return `400 Bad Request`.
- WHEN two mediators concurrently send `POST /api/mediations/:id/accept` for the same `FORWARDED` mediation THEN exactly one request SHALL succeed with `200` and the other SHALL fail with `409 Conflict`.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| MED-01 | P1: Forward Ticket and Conduct Mediation Lifecycle (Schema & RLS) | Design | Pending |
| MED-02 | P1: Forward Ticket and Conduct Mediation Lifecycle (Forward & List) | Design | Pending |
| MED-03 | P1: Forward Ticket and Conduct Mediation Lifecycle (Accept & Refuse) | Design | Pending |
| MED-04 | P1: Forward Ticket and Conduct Mediation Lifecycle (Close Mediation) | Design | Pending |
| MED-05 | P1: Draft, Formalize, and Answer Settlement Agreements (Draft & List) | Design | Pending |
| MED-06 | P1: Draft, Formalize, and Answer Settlement Agreements (Consumer Answer & Effective) | Design | Pending |
| MED-07 | P1: Draft, Formalize, and Answer Settlement Agreements (Record No Agreement) | Design | Pending |
| MED-08 | P2: Mediation Conversation Participation & Web Alignment | Design | Pending |

**Coverage:** 8 total, 8 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] All 10 mediation and agreement REST endpoints are live in `apps/api`, registered in `buildApp`, and validated against `@residencia/contracts`.
- [ ] `apps/api/test/tenancy.integration.test.ts` passes with `mediation`, `agreement`, and `agreement_acceptance` enforcing `company_isolation` RLS.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero skipped or weakened tests.
- [ ] End-to-end flow (forward → accept → exchange messages in `MEDIATION` conversation → draft agreement → consumer accept → ticket `RESOLVED`) is verified by automated integration tests.
