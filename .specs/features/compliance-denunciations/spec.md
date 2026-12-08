# Compliance Denunciations Channel Specification

## Problem Statement

`TicketType.DENUNCIA` currently shares the exact same visibility rules (`canReadTicket` / `readableTicketsCondition`), intake flow, and unrouted submission behavior as consumer complaints (`RECLAMACAO`). As a result, any staff member holding `TICKET_VIEW_ALL` can read sensitive whistleblowing reports (fraud, harassment, misconduct), violating confidentiality and compliance expectations.

## Goals

- [ ] Add `DENUNCIATION_VIEW` permission (bit 20 in `PERMISSION_BITS`, seeded on `ADMIN`, assignable to Compliance/Ouvidoria roles) so staff without it cannot see or read `DENUNCIA` tickets even if they hold `TICKET_VIEW_ALL`.
- [ ] Enforce confidentiality consistently across `canReadTicket`, `readableTicketsCondition`, ticket lists, detail, events, conversations, attachments, mediations, and assignment actions.
- [ ] Auto-route `DENUNCIA` submissions to `category.defaultSectorId` (with status `ROUTED` and a `ROUTED` event) when configured, keeping unrouted `DENUNCIA` tickets visible only to `INSTALLATION`-scoped `DENUNCIATION_VIEW` holders.
- [ ] Deliver a dedicated whistleblowing intake page in `apps/web` tailored for conduct/compliance reporting with anonymous submission guidance and confidentiality notice.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Custom role creation/deletion UI | Separate backlog item; administrators can already toggle `DENUNCIATION_VIEW` on existing roles via `/api/admin/roles/:id/permissions` |
| End-to-end client-side encryption of report text | Out of scope for current architecture; database RLS + permission isolation protect stored records |
| External whistleblowing hotline integrations | Not part of the platform specification |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Access control model for `DENUNCIA` | Dedicated permission `DENUNCIATION_VIEW` (bit 20), seeded on `ADMIN` and assignable to Compliance/Ouvidoria roles; without it, `TICKET_VIEW_ALL` does not grant access to `DENUNCIA` | Confirmed by user; follows `AGENTS.md` permission-based authorization without branching on `roleCode` | y |
| Auto-routing on `DENUNCIA` submission | If `category.defaultSectorId` is set (and sector is enabled), auto-route on creation (`sectorId = defaultSectorId`, `status = 'ROUTED'`, append `ROUTED` event); otherwise create as `SUBMITTED` visible only to `INSTALLATION` + `DENUNCIATION_VIEW` | Confirmed by user; directs reports straight to Compliance without exposing them to general triage | y |
| Assignee access to an assigned `DENUNCIA` | An employee explicitly assigned (`assigneeId = account.id`) with `TICKET_VIEW_ASSIGNED` can read/work the `DENUNCIA`, and `POST /api/tickets/:id/assign` requires the target assignee's role to hold `DENUNCIATION_VIEW` for `DENUNCIA` tickets | Prevents accidentally delegating a confidential denunciation to an unauthorized staff member | y |
| Existing `ADMIN` roles backfill | Migration updates existing `role` rows where `code = 'ADMIN'` to set bit 20 (`permission_mask = permission_mask | 1048576`) | Ensures existing installations immediately retain admin visibility over denunciations | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | Uses existing `CreateTicketRequest` (`type: 'DENUNCIA'`) validated by `@residencia/contracts`. |
| Failure / partial-failure states | `POST /api/tickets` auto-routing writes `ticket` (`ROUTED`), `SUBMITTED` event, `ROUTED` event, and confirmation `notification` in one atomic `withCompany` transaction. |
| Idempotency / retry / duplicate handling | Preserves existing `Idempotency-Key` behavior on `POST /api/tickets`. |
| Auth boundaries & rate limits | `canReadTicket` and `readableTicketsCondition` enforce `DENUNCIATION_VIEW` for staff; unauthorized callers get `404` on single-item routes and zero `DENUNCIA` rows in list routes. Assigning a `DENUNCIA` to an employee lacking `DENUNCIATION_VIEW` returns `400 Bad Request`. |
| Concurrency / ordering | Standard optimistic locking on ticket updates and role permission edits. |
| Data lifecycle / expiry | Denunciations follow the same retention and immutable `ticket_event` rules as tickets. |
| Observability | Auto-routing records `SUBMITTED` followed by `ROUTED` (`actorKind: 'SYSTEM'`, `actorId: null`, `note: sector.name`). |
| External-dependency failure | N/A because all checks run locally in PostgreSQL and Fastify. |
| State-transition integrity | `DENUNCIA` follows the formal `TicketStatus` machine; only visibility, assignment eligibility, and intake auto-routing differ. |

---

## User Stories

### P1: Confidential Access Control for `DENUNCIA` (`DENUNCIATION_VIEW`) ⭐ MVP

**User Story**: As a Compliance administrator, I want `DENUNCIA` tickets hidden from regular staff and managers who lack `DENUNCIATION_VIEW` so that sensitive whistleblowing reports remain strictly confidential.

**Why P1**: Core compliance and privacy requirement; prevents unauthorized disclosure of sensitive reports.

**Acceptance Criteria**:

1. The system SHALL define `DENUNCIATION_VIEW` at bit `20` in `PERMISSION_BITS` (without renumbering bits 0–19) and include it in `SEEDED_ROLES.ADMIN` (with SQL migration backfilling existing `ADMIN` roles).
2. WHILE a ticket has `type = 'DENUNCIA'`, WHEN a staff member without `DENUNCIATION_VIEW` (even with `TICKET_VIEW_ALL`) calls `GET /api/tickets` THEN the system SHALL exclude that ticket from the returned page and total count.
3. WHILE a ticket has `type = 'DENUNCIA'`, IF a staff member without `DENUNCIATION_VIEW` (and not the assignee) requests `GET /api/tickets/:id`, `/events`, `/conversations`, `/attachments`, or mediation/agreement routes THEN the system SHALL return `404 Not Found`.
4. WHEN a staff member holding both `TICKET_VIEW_ALL` and `DENUNCIATION_VIEW` requests `GET /api/tickets` THEN the system SHALL include `DENUNCIA` tickets within their `AccessScope` (`SECTOR` or `INSTALLATION`).
5. IF a manager/admin calls `POST /api/tickets/:id/assign` on a `DENUNCIA` ticket targeting an employee whose role does NOT hold `DENUNCIATION_VIEW` THEN the system SHALL reject the request with `400 Bad Request`.
6. The system SHALL keep `canReadTicket` and `readableTicketsCondition` 100% consistent across all combinations of `(AccountKind, permissions, AccessScope, TicketType)` verified by parity tests.

**Independent Test**: Create a `DENUNCIA` and a `RECLAMACAO` in the same sector; verify a manager with `TICKET_VIEW_ALL` (without `DENUNCIATION_VIEW`) sees only the `RECLAMACAO` and gets `404` on the `DENUNCIA`, while an admin or Compliance manager with `DENUNCIATION_VIEW` sees both.

---

### P1: Auto-Routing `DENUNCIA` on Submission ⭐ MVP

**User Story**: As a whistleblower, I want my denunciation to route directly to the Compliance sector configured on the category so that it bypasses general customer support queues.

**Why P1**: Eliminates manual exposure during general triage.

**Acceptance Criteria**:

1. WHEN a consumer submits `POST /api/tickets` with `type: 'DENUNCIA'` and a category whose `defaultSectorId` points to an enabled sector THEN the system SHALL persist the ticket with `sectorId = category.defaultSectorId` and `status = 'ROUTED'`, and append both `SUBMITTED` (`CONSUMER`) and `ROUTED` (`SYSTEM`) events in the same transaction.
2. WHEN a consumer submits `POST /api/tickets` with `type: 'DENUNCIA'` and a category with `defaultSectorId = null` (or disabled sector) THEN the system SHALL persist the ticket with `sectorId = null` and `status = 'SUBMITTED'`, readable only by the consumer and `INSTALLATION`-scoped staff holding `DENUNCIATION_VIEW`.
3. WHEN a consumer submits `POST /api/tickets` with `type: 'RECLAMACAO'` THEN the system SHALL preserve existing submission behavior (`status = 'SUBMITTED'`, `sectorId = null`).

**Independent Test**: Submit a `DENUNCIA` with a category linked to a Compliance sector and assert response has `status === 'ROUTED'`, `sectorId === complianceSector.id`, and two events (`SUBMITTED`, `ROUTED`).

---

### P2: Dedicated Whistleblowing Intake Page in `apps/web`

**User Story**: As a citizen or employee reporting misconduct, I want a dedicated denunciation form without irrelevant consumer-order fields and with clear confidentiality and anonymity options so that I feel safe submitting a report.

**Why P2**: Surfaces the specialized compliance intake flow in the web UI.

**Acceptance Criteria**:

1. WHEN a user opens the denunciation submission route (`/denunciar`) THEN the UI SHALL render a compliance-focused form (`categoryId`, `problem`, `details`, optional `incidentDate`, `involved`) without consumer-purchase prompts, displaying an explicit confidentiality notice and option to file anonymously.
2. WHEN the user submits the form THEN the frontend SHALL send `POST /api/tickets` with `type: 'DENUNCIA'` and display the returned `trackingCode` (and `accessKey` notice if anonymous, per `AD-001`).

**Independent Test**: Render `/denunciar` in Vitest/Testing Library, fill and submit the form, and assert `POST /api/tickets` is invoked with `type: 'DENUNCIA'`.

---

## Edge Cases

- IF a consumer who filed a `DENUNCIA` (anonymous or identified) calls `GET /api/tickets` or `GET /api/tickets/:id` THEN the system SHALL allow full read/reply access to their own denunciation.
- IF an administrator revokes `DENUNCIATION_VIEW` from a role via `PUT /api/admin/roles/:id/permissions` THEN affected employees SHALL immediately lose read access (`404`) on their next request (thanks to live session refresh).
- IF `GET /api/company/assignees` is called to populate the assignee picker for a `DENUNCIA` ticket THEN only employees whose role holds `DENUNCIATION_VIEW` SHOULD be assignable (or invalid selection rejected with `400`).

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| COMP-01 | P1: `DENUNCIATION_VIEW` Permission Bit, Contracts & Admin Backfill Migration | Design | Pending |
| COMP-02 | P1: Confidential Access Enforcement (`canReadTicket`, `readableTicketsCondition`, `assign`) | Design | Pending |
| COMP-03 | P1: Auto-Routing `DENUNCIA` on Submission | Design | Pending |
| COMP-04 | P2: Dedicated `/denunciar` Whistleblowing Form in Web UI | Design | Pending |

**Coverage:** 4 total, 4 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] No staff member without `DENUNCIATION_VIEW` can list, read, view events/conversations/attachments, or be assigned a `DENUNCIA` ticket.
- [ ] `DENUNCIA` submissions auto-route to `category.defaultSectorId` when enabled.
- [ ] Dedicated `/denunciar` UI submits `type: 'DENUNCIA'` with clear confidentiality guidance.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
