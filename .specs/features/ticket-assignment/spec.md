# Ticket Assignment to Mediators Specification

## Problem Statement

Administrators and Managers currently have no interface to assign a complaint to a specific mediator or handler. While the backend supports `POST /api/tickets/:id/assign` with `{ assigneeId }`, the only UI action available is "Assumir atendimento", which forces Managers or Admins to assign cases to themselves before work can proceed.

## Goals

- [ ] Provide an endpoint `GET /api/company/assignees` allowing staff with `TICKET_ASSIGN` or `STAFF_VIEW` to fetch enabled employees eligible for assignment.
- [ ] Enforce access scope on assignee queries: Managers (`SECTOR` scope) retrieve employees within their sector; Administrators (`INSTALLATION` scope) retrieve employees across all sectors.
- [ ] Add an assignment picker ("Atribuir a...") to `TicketTriageActions` in `apps/web` for staff accounts holding `TICKET_ASSIGN`.
- [ ] Maintain the existing "Assumir atendimento" action for quick self-assignment by mediators or managers.

## Out of Scope

- Automatic assignment rules (round-robin / load balancing).
- Assignment to non-employee accounts or consumers.
- Reassignment of closed tickets.

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Route endpoint | `GET /api/company/assignees` | Consistent with `GET /api/company/sectors` for company-scoped staff resources | y |
| Permission check | `TICKET_ASSIGN` or `STAFF_VIEW` | Staff responsible for triaging or managing staff need to list candidate assignees | y |
| UI Placement | In `TicketTriageActions` under "Atendimento" | Replaces single button with a combined self-assign or delegate picker for holders of `TICKET_ASSIGN` | y |

**Open questions:** none - all resolved or logged above.

---

## User Stories

### P1: List Eligible Assignees ⭐ MVP

**User Story**: As a Manager or Administrator triaging a case, I want to fetch the list of active employees eligible for assignment so that I can choose who will work the case.

**Why P1**: Foundation needed for the assignment picker.

**Acceptance Criteria**:

1. WHEN an authenticated employee with `TICKET_ASSIGN` or `STAFF_VIEW` requests `GET /api/company/assignees`, THEN the system SHALL return a list of enabled employees with id, name, sectorId, and sectorName.
2. WHILE the caller holds `SECTOR` scope, the system SHALL return only employees belonging to the caller's sector.
3. WHILE the caller holds `INSTALLATION` scope, the system SHALL return all enabled employees.
4. IF a consumer or unauthenticated caller requests `GET /api/company/assignees`, THEN the system SHALL return 403 Forbidden.

**Independent Test**: Request `GET /api/company/assignees` with Admin, Manager, and Mediator credentials and assert status and sector filtering.

---

### P2: Assign Ticket via UI Picker

**User Story**: As a Manager or Administrator, I want to select an eligible mediator from a dropdown and click "Atribuir" so that the case is routed to them without me having to assume it myself.

**Why P2**: Unlocks operational delegation in the platform.

**Acceptance Criteria**:

1. WHERE an employee holds `TICKET_ASSIGN` and the ticket is open, the system SHALL display an assignee selection dropdown alongside the "Assumir atendimento" action.
2. WHEN the user selects an assignee and submits, THEN the system SHALL call `POST /api/tickets/:id/assign` with `{ assigneeId }` and update the UI status.
3. IF the ticket is already assigned to the selected employee, THEN the system SHALL disable the submit button.

**Independent Test**: Mount `TicketTriageActions` for an account with `TICKET_ASSIGN`, select an assignee and verify the mutation is triggered with the chosen employee ID.

---

## Edge Cases

- IF the employee list query fails, THEN the system SHALL render a descriptive error alert without crashing triage.
- IF an assignee has no assigned sector, THEN the system SHALL display them with an appropriate label or under general staff.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| ASSIGN-01 | P1: List Eligible Assignees Endpoint | Tasks | Verified |
| ASSIGN-02 | P1: Scope-bound Assignees Filter | Tasks | Verified |
| ASSIGN-03 | P2: Assignee Picker UI Component | Tasks | Verified |
| ASSIGN-04 | P2: Ticket Assignment Execution | Tasks | Verified |

**Coverage:** 4 total, 4 mapped to tasks, 0 unmapped.

---

## Success Criteria

- [ ] Managers and Admins can assign a ticket directly to any eligible mediator in the browser.
- [ ] 100% of API and Web test suites pass.
- [ ] Row-level security and permission boundaries strictly preserved.
