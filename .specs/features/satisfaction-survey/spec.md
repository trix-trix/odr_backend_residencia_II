# Satisfaction Survey Specification

## Problem Statement

The ODR user flows call for a post-resolution satisfaction survey and `packages/contracts/src/surveys.ts` already defines dynamic survey schemas (`SurveyResponse`, `SurveyQuestion`, `SubmitSurveyRequest`, `SubmitSurveyResponse`), but no database tables, API endpoints, or web UI exist. Without this module, companies cannot configure satisfaction questionnaires or collect post-resolution feedback from consumers.

## Goals

- [ ] Persist configurable surveys, questions, ticket submissions, and answers in PostgreSQL (`survey`, `survey_question`, `survey_submission`, `survey_answer`) with `company_id`, composite FKs, CHECK constraints, and `company_isolation` RLS.
- [ ] Seed a default `SATISFACTION` survey (3 score 1–5 questions + 1 optional text comment) for companies and allow administrators (`INSTALLATION_CONFIGURE`) to configure survey questions.
- [ ] Expose consumer survey read/submit endpoints (`GET /api/tickets/:id/survey`, `POST /api/tickets/:id/survey`) allowing exactly one optional response per resolved or closed ticket without blocking ticket closure.
- [ ] Render the post-resolution survey card/modal in `apps/web` for the ticket's consumer and the admin question configuration UI.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Company-wide `CLIMATE` surveys for staff | Schema supports `SurveyType` (`SATISFACTION | CLIMATE`), but climate survey distribution and dashboards are a separate feature |
| Blocking ticket `CLOSED` on unanswered surveys | Confirmed product decision: satisfaction survey is optional and never prevents closure |
| Aggregate satisfaction KPIs & CSV export | Covered by Feature 6 (`reports-audit-lgpd`), which will query `survey_submission` / `survey_answer` |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Survey optionality on ticket closure | Optional: staff may close (`RESOLVED -> CLOSED`) without waiting for a survey, and the consumer may respond once while the ticket is `RESOLVED` or `CLOSED` | Confirmed by user; avoids stalling ticket closure when consumers do not return | y |
| Questionnaire model | Dynamic admin-configurable questionnaire using `packages/contracts/src/surveys.ts` (`survey`, `survey_question`, `survey_submission`, `survey_answer`), seeded with 3 default 1–5 score questions (agility, clarity, resolution) + 1 optional comment | Confirmed by user; reuses existing contracts and supports future survey types | y |
| Editing questions after answers exist | Updating the company's satisfaction survey creates a new active `survey` version (closing the previous one as `CLOSED`) so historical `survey_answer` rows stay linked to the exact questions answered | Preserves audit integrity without mutating historical questions | y |
| Duplicate submission prevention | `UNIQUE (company_id, ticket_id)` on `survey_submission` guarantees at most one response per ticket (`409 Conflict` on retry) | Prevents ballot stuffing and double-counting in KPIs | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | Strict validation via `SubmitSurveyRequest` and `CreateSurveyRequest` in `@residencia/contracts`, plus server-side validation that every required question is answered, `SCORE` answers lie within `[scoreMin, scoreMax]`, `CHOICE` answers match `choices`, and `TEXT` <= 2000 chars. |
| Failure / partial-failure states | Creating/replacing a survey and submitting answers each run inside a single `withCompany` transaction so partial question/answer writes roll back atomically. |
| Idempotency / retry / duplicate handling | Duplicate `POST /api/tickets/:id/survey` caught by `UNIQUE (company_id, ticket_id)` (`23505` -> `409 Conflict`). |
| Auth boundaries & rate limits | `GET/POST /api/tickets/:id/survey`: consumer owner (`SURVEY_RESPOND` + `account.id === ticket.consumerId`); unreadable tickets return `404`; staff calling `POST` get `403`. Admin config routes under `/api/admin/surveys/satisfaction` require `INSTALLATION_CONFIGURE`. |
| Concurrency / ordering | Unique constraint on `(company_id, ticket_id)` serializes concurrent submissions; question order pinned by `position` (`UNIQUE (company_id, survey_id, position)`). |
| Data lifecycle / expiry | Previous survey templates transition to `CLOSED` when replaced; submitted answers remain immutable. |
| Observability | Submitting a survey does not leak consumer identity in `SubmitSurveyResponse` (per `surveys.ts` contract); DB errors sanitized by `errors` plugin. |
| External-dependency failure | N/A because surveys interact only with PostgreSQL. |
| State-transition integrity | Surveys can only be answered when `ticket.status IN ('RESOLVED', 'CLOSED')` (`409` while ticket is still open/in progress). |

---

## User Stories

### P1: Schema, Default Satisfaction Survey & Admin Configuration ⭐ MVP

**User Story**: As an administrator, I want a default satisfaction survey ready out of the box and the ability to customize its questions (`SCORE`, `CHOICE`, `TEXT`) so that our company measures the exact service metrics we care about.

**Why P1**: Provides the configurable survey foundation required before consumers can respond.

**Acceptance Criteria**:

1. The system SHALL persist `survey`, `survey_question`, `survey_submission`, and `survey_answer` with `company_id`, composite `(company_id, id)` FKs, `CHECK` constraints, and `company_isolation` RLS policies for `residencia_app`.
2. WHEN a company has no `OPEN` `SATISFACTION` survey yet and `GET /api/tickets/:id/survey` or `GET /api/admin/surveys/satisfaction` is called THEN the system SHALL lazily seed (or company signup seeds) the default `OPEN` `SATISFACTION` survey with 3 required `SCORE` (1–5) questions and 1 optional `TEXT` question.
3. WHEN an administrator (`INSTALLATION_CONFIGURE`) sends `PUT /api/admin/surveys/satisfaction` with valid `CreateSurveyRequest` THEN the system SHALL mark any previous `OPEN` `SATISFACTION` survey as `CLOSED`, insert the new `OPEN` survey and its ordered questions atomically, and return `200` with `SurveyResponse`.

**Independent Test**: Call `GET /api/admin/surveys/satisfaction` to verify default questions, replace them via `PUT /api/admin/surveys/satisfaction`, and verify the updated `SurveyResponse` and RLS isolation.

---

### P1: Consumer Post-Resolution Survey Fetch & Submission ⭐ MVP

**User Story**: As a consumer whose ticket has been resolved or closed, I want to view and submit the satisfaction survey once so that I can rate the service and mediation quality.

**Why P1**: Completes the post-resolution feedback loop in the ODR user flow.

**Acceptance Criteria**:

1. WHEN the ticket's consumer calls `GET /api/tickets/:id/survey` for a `RESOLVED` or `CLOSED` ticket that has not been answered yet THEN the system SHALL return `200` with `{ answered: false, survey: SurveyResponse }`.
2. WHEN the ticket's consumer calls `GET /api/tickets/:id/survey` after submitting THEN the system SHALL return `200` with `{ answered: true, answeredOn: <ISO date>, survey: SurveyResponse }`.
3. WHEN the ticket's consumer (`SURVEY_RESPOND`) sends `POST /api/tickets/:id/survey` with valid `SubmitSurveyRequest` for an unanswered `RESOLVED` or `CLOSED` ticket THEN the system SHALL validate every item against the active survey's questions, persist `survey_submission` + `survey_answer` rows atomically, and return `201` with `SubmitSurveyResponse`.
4. The system SHALL allow `POST /api/tickets/:id/close` to succeed regardless of whether a `survey_submission` exists for that ticket.

**Independent Test**: Resolve a ticket, fetch `GET /api/tickets/:id/survey` as consumer, submit valid scores/text via `POST /api/tickets/:id/survey`, verify `201` with `status: 'RECORDED'`, and confirm a second submission returns `409`.

---

### P2: Web UI for Consumer Evaluation & Admin Survey Configuration

**User Story**: As a consumer or administrator, I want a clean evaluation card on resolved/closed tickets and a survey configuration section in administration so that surveys are usable end-to-end in the browser.

**Why P2**: Surfaces the survey APIs in `apps/web`.

**Acceptance Criteria**:

1. WHEN a consumer opens a `RESOLVED` or `CLOSED` ticket with `answered: false` THEN the ticket detail page SHALL render an interactive survey form matching the dynamic `SurveyQuestion[]` (`SCORE`, `CHOICE`, `TEXT`) and confirm receipt on submit.
2. WHEN an administrator opens the satisfaction survey configuration view in `/administracao` THEN the UI SHALL load current questions and allow saving updated questions via `PUT /api/admin/surveys/satisfaction`.

**Independent Test**: Render the consumer survey card and admin survey editor in Vitest/Testing Library and verify validation, submission, and answered state.

---

## Edge Cases

- IF a consumer calls `GET` or `POST /api/tickets/:id/survey` while `ticket.status` is `SUBMITTED`, `ROUTED`, `IN_SERVICE`, `IN_NEGOTIATION`, or `IN_MEDIATION` THEN the system SHALL return `409 Conflict`.
- IF a consumer submits `POST /api/tickets/:id/survey` a second time for the same ticket THEN the system SHALL return `409 Conflict`.
- IF a submission omits a `required: true` question, references an unknown `questionId`, provides a `SCORE` outside `[scoreMin, scoreMax]`, or provides a `CHOICE` not in `choices` THEN the system SHALL return `400 Bad Request`.
- IF a staff member calls `POST /api/tickets/:id/survey` THEN the system SHALL return `403 Forbidden`.
- IF a caller accesses a ticket from another consumer or another company THEN the system SHALL return `404 Not Found`.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| SURV-01 | P1: Survey Schema, Migrations & RLS | Design | Pending |
| SURV-02 | P1: Default Seeding & Admin Survey Config (`GET/PUT /api/admin/surveys/satisfaction`) | Design | Pending |
| SURV-03 | P1: Consumer Survey Read & Submit (`GET/POST /api/tickets/:id/survey`) | Design | Pending |
| SURV-04 | P2: Web Consumer Survey Card & Admin Config UI | Design | Pending |

**Coverage:** 4 total, 4 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] All 4 survey tables enforce composite FKs and `company_isolation` RLS (`tenancy.integration.test.ts` passes).
- [ ] Consumers can answer a dynamic satisfaction survey once after resolution/closure; staff can close tickets without waiting for survey answers.
- [ ] Administrators can customize questions without corrupting previously submitted answers.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
