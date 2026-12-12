# Employee Climate Survey Specification

## Problem Statement

Companies on ODRCOM can measure consumer satisfaction per chamado (`modules/surveys`), but have no way to hear their own staff. Staff will only answer a satisfaction and climate survey honestly if no one at the company, administrators included, can tie an answer to the person who gave it. The owner decided the survey is anonymous, with protection against answering twice.

## Goals

- [ ] Staff holding the new `CLIMATE_SURVEY_MANAGE` permission run survey cycles (`DRAFT -> OPEN -> CLOSED`) seeded with a default question set, every management action audited.
- [ ] Any signed-in employee answers the open cycle once; the stored answers carry nothing that links them to the employee.
- [ ] Results are only aggregates, only for closed cycles, and only when at least `CLIMATE_SURVEY_MIN_RESPONDENTS` (5) people answered each cut; otherwise "dados insuficientes".
- [ ] Web pages for answering and for managing/reading results, with routes and sidebar items, in the Warm Paper look and WCAG AA.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Custom questions or editing a cycle's questions | Minimum scope is a default set; every cycle copies it at creation |
| Results by sector, role or any other cut | A sector (or role) on an answer is a quasi-identifier in small teams; answers store no such column, so no cut can exist |
| Live results while a cycle is open | Comparing results before and after one person answers reveals that person's answers (differencing) |
| Deleting, renaming or reopening a cycle | Not asked; a closed cycle stays closed |
| E-mail or in-app reminders to staff | Not asked; a reminder log would also record who was still pending |
| CSV export of results | Not asked |
| AI, moderation or redaction of free text | Owner decision: free text is stored as typed, with a warning in the UI |
| Purging participation rows after a cycle closes | Data-minimization option left to the owner (see Assumptions) |
| The consumer satisfaction survey (`modules/surveys`, `satisfaction_survey`) | Untouched by this feature |

---

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Anonymity model | Anonymous with anti-duplicity: a participation table (`company_id, survey_id, employee_id`, unique) and an answers table with no employee column, written in the same transaction | Owner decision relayed by the orchestrator | y |
| Who manages cycles and reads results | New permission `CLIMATE_SURVEY_MANAGE` (bit 21), granted to the seeded `ADMIN` role and backfilled on existing `ADMIN` roles; not granted to `MANAGER`; the role's scope is not checked because results are company-wide aggregates | Orchestrator asked for a permission of its own; `ADMIN` default follows `DENUNCIATION_VIEW` (AD-006) | y |
| Who answers | Any signed-in employee (`account.kind = 'EMPLOYEE'`), whatever the role; consumers get `403` | Orchestrator rule | y |
| Route prefix | `/api/climate-surveys/...`, not `/api/admin/...` | The auth hook forces `INSTALLATION_CONFIGURE` on every `/api/admin/*` route (`apps/api/src/plugins/auth.ts:61`), which would override the new permission | y |
| Minimum respondents | `CLIMATE_SURVEY_MIN_RESPONDENTS = 5` in `packages/contracts`, applied to the cycle and again to each question | Orchestrator rule ("por recorte") | y |
| When results are visible | Only after the cycle is `CLOSED`; while `DRAFT` or `OPEN` the results endpoint lists the questions without values | Blocks differencing between two reads around one person's answer | n |
| What an answer row stores | Cycle, question and value only: no employee id, no submission id grouping one person's answers, no timestamp or date | Orchestrator allowed "date or cycle"; cycle alone leaves no time to cross with request logs, and ungrouped rows keep one person's answers from forming a fingerprint | n |
| Free-text results | Shown only when the cycle is closed, it has at least 5 respondents and the question itself has at least 5 comments; sorted alphabetically (never insertion order), with no link to scores | The comments are their own cut; insertion order would match the order people answered | n |
| One open cycle per company | At most one `OPEN` cycle per company (partial unique index); opening a second returns `409` | Keeps "the pending survey" unambiguous for staff | n |
| Question set | Every cycle copies the default set at creation: five required 1–5 questions (liderança, carga de trabalho, comunicação, pertencimento, recomendação) and one optional free-text question | Results always refer to the exact questions shown | n |
| Empty optional text | Text that is empty after trimming is not stored | An empty string is not an answer | n |
| Same-transaction write vs. database internals | Participation and answers share one transaction as required, so both rows carry the same PostgreSQL `xmin`; someone with direct SQL access could join them through it. Not mitigated here; reported as a residual risk | Mitigations (separate transactions, delayed batch writes, purging participation at close) change the owner's design | n |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | Zod contracts in `packages/contracts/src/climate.ts`: title trimmed 1–200; at most 50 answer items; score integer 1–5; text at most 2000 chars; exactly one of score/text per item. The server checks every item against the cycle's questions (CLIM-05). |
| Failure / partial-failure states | Each request runs in one `withCompany` transaction: a failed submission leaves neither participation nor answers (CLIM-05), and a failed state change leaves no audit entry (CLIM-03). |
| Idempotency / retry / duplicate handling | `UNIQUE (company_id, survey_id, employee_id)` on participation: a second submission returns `409`, also when two arrive at once (CLIM-05). Repeating open/close returns `409`. |
| Auth boundaries & rate limits | Management and results: `CLIMATE_SURVEY_MANAGE`. Answering: any employee. Consumers: `403`. Another company's cycle: `404` (RLS). Rate limit: N/A because every route needs a staff session and a staff member can write at most one submission per cycle. |
| Concurrency / ordering | Participation unique constraint serializes duplicate submissions; a submission locks its cycle `FOR SHARE`, so closing waits for in-flight submissions and later ones see `CLOSED`; the partial unique index serializes concurrent opens. |
| Data lifecycle / expiry | Cycles, questions, participation and answers are kept; no deletion in scope. Purging participation after close is an owner decision (Assumptions). |
| Observability | Only create/open/close are audited, with the cycle id and title. Nothing logs, audits or counts a submission per person; error bodies are never logged (`apps/api/src/plugins/errors.ts`). |
| External-dependency failure | N/A because the feature uses only PostgreSQL. |
| State-transition integrity | `DRAFT -> OPEN -> CLOSED` only, guarded in the service (`409`) and by `CHECK` constraints tying `opened_at`/`closed_at` to the status. |

---

## User Stories

### P1: Manage climate survey cycles ⭐ MVP

**User Story**: As a staff member holding `CLIMATE_SURVEY_MANAGE`, I want to create a survey cycle with the default questions, open it and close it, so the team can answer during a set period.

**Why P1**: Nothing can be answered or measured without a cycle.

**Acceptance Criteria**:

1. WHEN a caller with `CLIMATE_SURVEY_MANAGE` sends `POST /api/climate-surveys` with a valid title THEN the system SHALL return `201` with a `DRAFT` cycle whose six questions are, in order, the five required 1–5 questions (liderança, carga de trabalho, comunicação, pertencimento, recomendação) and one optional free-text question.
2. WHEN a caller with `CLIMATE_SURVEY_MANAGE` sends `POST /api/climate-surveys/:id/open` for a `DRAFT` cycle while no other cycle of the company is `OPEN` THEN the system SHALL return `200` with the cycle `OPEN` and `openedAt` set.
3. WHEN a caller with `CLIMATE_SURVEY_MANAGE` sends `POST /api/climate-surveys/:id/close` for an `OPEN` cycle THEN the system SHALL return `200` with the cycle `CLOSED` and `closedAt` set.
4. IF open is sent for a cycle that is not `DRAFT`, or close for a cycle that is not `OPEN`, THEN the system SHALL return `409` and leave the cycle unchanged.
5. IF open is sent while another cycle of the same company is `OPEN` THEN the system SHALL return `409`.
6. WHEN create, open or close succeeds THEN the system SHALL append exactly one `audit_log` entry (`CLIMATE_SURVEY_CREATED`, `CLIMATE_SURVEY_OPENED` or `CLIMATE_SURVEY_CLOSED`) with target type `climate_survey` and the cycle id, in the same transaction.
7. WHEN a caller with `CLIMATE_SURVEY_MANAGE` sends `GET /api/climate-surveys` THEN the system SHALL return `200` with the company's cycles, newest first, each with its status, timestamps and number of respondents.
8. IF a signed-in caller without `CLIMATE_SURVEY_MANAGE` calls any management or results route THEN the system SHALL return `403`.

**Independent Test**: Create, open and close a cycle over HTTP as an admin; check status codes, timestamps, the three audit entries, and `403` for a mediator.

---

### P1: Answer the open cycle once, anonymously ⭐ MVP

**User Story**: As an employee, I want to see the open climate survey and answer it once, so I can give honest feedback that no one can trace back to me.

**Why P1**: The reason the feature exists.

**Acceptance Criteria**:

1. WHEN an employee sends `GET /api/climate-surveys/current` while a cycle is `OPEN` and they have not answered it THEN the system SHALL return `200` with `{ survey: { id, title, questions }, answered: false }`.
2. WHEN an employee sends `GET /api/climate-surveys/current` after answering the open cycle THEN the system SHALL return `200` with `answered: true`.
3. WHEN an employee sends `GET /api/climate-surveys/current` while no cycle is `OPEN` THEN the system SHALL return `200` with `{ survey: null, answered: false }`.
4. WHEN an employee sends `POST /api/climate-surveys/:id/responses` with valid answers for the `OPEN` cycle they have not answered THEN the system SHALL store one participation row and one answer row per answered question in one transaction and return `201` with `{ surveyId, status: 'RECORDED' }`.
5. The system SHALL store each answer with only its company, cycle, question and value: no employee id, no session or request data, no grouping id and no timestamp.
6. IF the employee already answered the cycle, including when two of their submissions arrive at the same time, THEN the system SHALL return `409` for every submission but the first and keep exactly one participation row and one set of answers.
7. IF the submission's answer rows were written and its participation row then fails THEN the system SHALL roll back those answer rows.
8. IF the cycle is `DRAFT` or `CLOSED` THEN the system SHALL return `409` to a submission and store nothing.
9. IF a submission misses a required question, repeats a question, names a question outside the cycle, sends text to a 1–5 question or a score to the free-text question THEN the system SHALL return `400` and store nothing.
10. IF a score is outside 1–5 or not an integer, or a text exceeds 2000 characters, THEN the system SHALL return `400`.
11. WHEN the optional free-text answer is empty after trimming THEN the system SHALL store no answer row for it.
12. IF a consumer calls `GET /api/climate-surveys/current` or `POST /api/climate-surveys/:id/responses` THEN the system SHALL return `403`.
13. IF the cycle id belongs to another company THEN the system SHALL return `404`.

**Independent Test**: Open a cycle, answer as an employee, check `201`, then `answered: true`, a `409` on the second try, and that the answer rows hold no employee reference.

---

### P1: Aggregated results with a minimum of respondents ⭐ MVP

**User Story**: As a staff member holding `CLIMATE_SURVEY_MANAGE`, I want each closed cycle's aggregated results, so I can act on the team's climate without seeing any individual.

**Why P1**: Without results the survey is pointless; without the minimum it stops being anonymous.

**Acceptance Criteria**:

1. WHILE a cycle is `DRAFT` or `OPEN` the system SHALL answer `GET /api/climate-surveys/:id/results` with outcome `NOT_CLOSED`, the respondent count and the questions with every value null.
2. WHEN a closed cycle has fewer than 5 respondents THEN the system SHALL return outcome `INSUFFICIENT_DATA` with every value null.
3. WHEN a closed cycle has at least 5 respondents THEN the system SHALL return outcome `AVAILABLE` and, for each 1–5 question with at least 5 answers, the average rounded to two decimals and the count of each score from 1 to 5.
4. WHEN a closed cycle has at least 5 respondents and its free-text question has at least 5 comments THEN the system SHALL return the comments sorted alphabetically; with fewer than 5 comments it SHALL return null for them.
5. The system SHALL never return employee ids or names, answer ids, per-person rows or timestamps of answers in results.
6. IF the cycle id belongs to another company THEN the system SHALL return `404`.

**Independent Test**: Close cycles with 4 and with 5 respondents and compare the outcomes; check averages, counts, the comment threshold and alphabetical order.

---

### P1: Permission and storage ⭐ MVP

**User Story**: As the platform, I need the new permission and anonymous storage isolated per company, so the rules above hold for any writer.

**Why P1**: Every story above depends on it.

**Acceptance Criteria**:

1. The system SHALL define `CLIMATE_SURVEY_MANAGE` at permission bit 21, include it in the seeded `ADMIN` role, and add bit 21 to every existing role with code `ADMIN` through a migration.
2. The system SHALL persist `climate_survey`, `climate_survey_question`, `climate_survey_participation` and `climate_survey_answer` with `company_id`, composite `(company_id, …)` foreign keys, and the `company_isolation` RLS policy and grants for `residencia_app`.
3. IF a writer that bypasses RLS points a question, participation or answer at a row of another company THEN the database SHALL reject it with the composite foreign key.
4. The system SHALL allow at most one participation row per company, cycle and employee, and at most one `OPEN` cycle per company.

**Independent Test**: Tenancy and persistence integration tests over the four tables.

---

### P2: Web pages

**User Story**: As an employee or a manager of the survey, I want pages to answer the survey and to run cycles and read results, so I don't need the API.

**Why P2**: The API alone delivers the rules; the pages make them usable.

**Acceptance Criteria**:

1. WHEN an employee opens `/pesquisa-de-clima` with an unanswered open cycle THEN the page SHALL show each 1–5 question as a labelled radio group, the optional text field with a warning that free text may identify the author, and a send button that posts the answers.
2. WHEN the employee has answered the open cycle THEN the page SHALL show a confirmation instead of the form.
3. WHEN there is no open cycle THEN the page SHALL say there is no survey open.
4. IF the employee sends the form with a required question unanswered THEN the page SHALL show an error tied to that question and not call the API.
5. WHEN an account holding `CLIMATE_SURVEY_MANAGE` opens `/pesquisa-de-clima/gestao` THEN the page SHALL list the cycles and let it create, open and close a cycle and read the results of a cycle.
6. WHEN results come back as `NOT_CLOSED` or `INSUFFICIENT_DATA`, or a question has null values, THEN the page SHALL say "Dados insuficientes" (or that results appear after closing) instead of a value.
7. The sidebar SHALL show "Pesquisa de clima" to every employee and "Gestão do clima" only to accounts holding `CLIMATE_SURVEY_MANAGE`; consumers see neither.

**Independent Test**: Vitest + Testing Library page tests with a stubbed `fetch`.

---

## Edge Cases

- IF two employees answer at the same time THEN the system SHALL accept both (`201`).
- IF a cycle is closed while a submission is in flight THEN the system SHALL either store that submission completely before the close or reject it with `409`.
- IF two different draft cycles are opened at the same time THEN the system SHALL open one and return `409` to the other.
- WHEN an employee joins the company after a cycle opened THEN the system SHALL let them answer it.
- IF the cycle id is not a UUID THEN the system SHALL return `400`.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| CLIM-01 | P1: Permission bit 21, ADMIN default and backfill | Tasks | Implementing |
| CLIM-02 | P1: Four tables, composite FKs, RLS, uniqueness | Tasks | Implementing |
| CLIM-03 | P1: Cycle management (create/open/close/list) with audit | Tasks | Implementing |
| CLIM-04 | P1: Current open cycle for the employee | Tasks | Implementing |
| CLIM-05 | P1: Anonymous single submission | Tasks | Implementing |
| CLIM-06 | P1: Aggregated results with minimum respondents | Tasks | Implementing |
| CLIM-07 | P2: Employee answer page, route and menu item | Tasks | Implementing |
| CLIM-08 | P2: Management/results page, route and menu item | Tasks | Implementing |

**Coverage:** 8 total, 8 mapped to tasks, 0 unmapped.

---

## Success Criteria

- [ ] No table, log or audit entry written by a submission links an employee to an answer.
- [ ] No results value is ever returned for an open cycle or for a cut below 5 respondents.
- [ ] `pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass with zero regressions.
