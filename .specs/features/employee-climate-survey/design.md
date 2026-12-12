# Employee Climate Survey Design

**Spec**: `.specs/features/employee-climate-survey/spec.md`
**Status**: Approved (orchestrator decisions; assumptions logged in the spec)

---

## Architecture Overview

A new API module `apps/api/src/modules/climate/` owns four company-owned tables. Management and results routes require `CLIMATE_SURVEY_MANAGE`; the two employee routes require only a staff session. Anonymity is structural: the answer table has no column that points at a person or a moment, and the participation table, which does point at a person, has nothing that points at an answer.

```mermaid
flowchart TD
    EmpWeb["apps/web /pesquisa-de-clima"] -->|GET current, POST responses| Routes["modules/climate/routes.ts"]
    MgrWeb["apps/web /pesquisa-de-clima/gestao"] -->|list, create, open, close, results| Routes
    Routes --> Pure["modules/climate/answers.ts (checkAnswers, resultsOf: pure)"]
    Routes -->|withCompany| DB["climate_survey, climate_survey_question, climate_survey_participation, climate_survey_answer (RLS)"]
    Routes -->|create/open/close only| Audit["reports/audit.ts recordAuditEvent"]
```

### Submission (one transaction)

1. `SELECT … FROM climate_survey WHERE id = :id FOR SHARE` → `404` if RLS hides it, `409` unless `OPEN`. The share lock makes a concurrent close wait for this transaction.
2. Participation for `(survey, employee)` already exists → `409`.
3. Load the cycle's questions; `checkAnswers(questions, items)` → `400` with `fieldErrors`.
4. `INSERT` the answer rows: company, cycle, question, value. Nothing else.
5. `INSERT` the participation row. A concurrent duplicate fails here (`23505` on `climate_survey_participation_unique`) → `409`, and the rollback removes the answers written in step 4.
6. Commit → `201 { surveyId, status: 'RECORDED' }`. No log line, audit entry, notification or counter names the employee.

Answers are written before participation on purpose: a duplicate that reaches step 5 has already written answers, so the concurrency tests prove the rollback instead of never exercising it.

### Results

`GET /api/climate-surveys/:id/results` decides the outcome before reading any value: `NOT_CLOSED` unless the cycle is `CLOSED`; `INSUFFICIENT_DATA` when participation count < `CLIMATE_SURVEY_MIN_RESPONDENTS`; otherwise it reads score counts grouped by `(question, score)` and the comments, and `resultsOf` builds per-question values, applying the minimum again per question and sorting comments alphabetically.

---

## Code Reuse Analysis

| Component | Location | How to Use |
| --- | --- | --- |
| `withCompany`, `isUniqueViolation` | `apps/api/src/db/index.ts` | Every query; map `climate_survey_participation_unique` and `climate_survey_one_open_per_company` to `409` |
| `companyOwner`, `oneOf`, `values`, `timestamptz` | `apps/api/src/db/schema.ts` | Table definitions follow the file's conventions |
| `recordAuditEvent` | `apps/api/src/modules/reports/audit.ts` | Create/open/close audit entries inside the same transaction |
| `config.access` permission check | `apps/api/src/plugins/auth.ts` | `{ permission: 'CLIMATE_SURVEY_MANAGE' }` on management routes |
| `IdParam`, `SurveyStatus` | `packages/contracts` | Route params; cycle status enum (`DRAFT`, `OPEN`, `CLOSED`) |
| RLS migration pattern | `apps/api/drizzle/0024_company_ai_settings_rls.sql` | Grants + `company_isolation` for the four tables |
| Backfill pattern | `apps/api/drizzle/0015_denunciation_view_admin_backfill.sql` | Bit 21 on existing `ADMIN` roles |
| Test harness | `apps/api/test/support/{harness,admin,fixtures}.ts` | `signInStaff`, `signInEmployee`, `insertRole`, `requestMeetingAConcurrentEdit`-style lock wait |
| Web patterns | `apps/web/src/pages/mediation-settings-admin-page.tsx`, `src/lib/api/client.ts`, `src/router/guards.ts`, `src/components/ui/radio-group.tsx` | Page shell, `apiRequest` with contract schemas, guards, Base UI radio groups |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/climate.ts` (new) | Request/response schemas and constants, exported from `index.ts` |
| `packages/contracts/src/enums.ts`, `audit.ts` | `CLIMATE_SURVEY_MANAGE`; three `AuditAction` values |
| `apps/api/src/modules/permissions/permissions.ts` | Bit 21 |
| `apps/api/src/app.ts` | Register `climateSurveyRoutes` |
| `apps/web/src/router/routes.ts`, `app/root-layout.tsx`, `app/app-sidebar.tsx` | Two routes, two sidebar entries |
| `apps/web/src/lib/labels.ts`, `features/admin/permission-groups.ts`, `features/admin/audit-format.ts` | Labels for the permission and audit actions |

---

## Data Models

- **`climate_survey`**: `id`, `version`, `company_id`, `title varchar(200)`, `status` (`DRAFT|OPEN|CLOSED`), `created_at`, `opened_at`, `closed_at`. `UNIQUE (company_id, id)`; partial unique index `climate_survey_one_open_per_company (company_id) WHERE status = 'OPEN'`; CHECKs: status valid, `(status = 'DRAFT') = (opened_at IS NULL)`, `(status = 'CLOSED') = (closed_at IS NOT NULL)`.
- **`climate_survey_question`**: `id`, `version`, `company_id`, `survey_id`, `position`, `prompt varchar(500)`, `answer_type` (`SCORE|TEXT`), `required`. `UNIQUE (company_id, survey_id, id)` (target of the answer FK), `UNIQUE (company_id, survey_id, position)`; FK `(company_id, survey_id) -> climate_survey`.
- **`climate_survey_participation`**: `id`, `version`, `company_id`, `survey_id`, `employee_id`. Nothing else: no timestamp. `UNIQUE (company_id, survey_id, employee_id)`; FKs to `climate_survey` and `employee (company_id, id)`.
- **`climate_survey_answer`**: `id`, `version`, `company_id`, `survey_id`, `question_id`, `score`, `text varchar(2000)`. No employee, no submission id, no timestamp. FK `(company_id, survey_id, question_id) -> climate_survey_question (company_id, survey_id, id)`, so an answer cannot name a question of another cycle or company; CHECKs: exactly one of `score`/`text`, `score BETWEEN 1 AND 5`.

All four: `company_isolation` RLS + `GRANT SELECT, INSERT, UPDATE, DELETE TO residencia_app`.

## API

| Route | Access | Body / Response |
| --- | --- | --- |
| `GET /api/climate-surveys` | `CLIMATE_SURVEY_MANAGE` | `ClimateSurveyList` |
| `POST /api/climate-surveys` | `CLIMATE_SURVEY_MANAGE` | `CreateClimateSurveyRequest` → `201 ClimateSurveySummary` |
| `POST /api/climate-surveys/:id/open` | `CLIMATE_SURVEY_MANAGE` | → `ClimateSurveySummary` |
| `POST /api/climate-surveys/:id/close` | `CLIMATE_SURVEY_MANAGE` | → `ClimateSurveySummary` |
| `GET /api/climate-surveys/:id/results` | `CLIMATE_SURVEY_MANAGE` | → `ClimateSurveyResults` |
| `GET /api/climate-surveys/current` | employee session | → `CurrentClimateSurvey` |
| `POST /api/climate-surveys/:id/responses` | employee session | `SubmitClimateSurveyRequest` → `201 SubmitClimateSurveyResponse` |

## Web

- `/pesquisa-de-clima` (`requireEmployee` guard, new): the open cycle's form. Each score question is a Base UI `RadioGroup` labelled by the prompt (1 = "Discordo totalmente" … 5 = "Concordo totalmente"); the text question carries the warning "O que você escrever pode identificar você. Evite nomes, datas e detalhes que só você conhece."; answered and empty states.
- `/pesquisa-de-clima/gestao` (`requirePermission('CLIMATE_SURVEY_MANAGE')`): create form (title), cycle list with open/close actions (close asks for confirmation), results panel per cycle with "Dados insuficientes" for null values.
- Sidebar: "Pesquisa de clima" for every employee (`exact`), "Gestão do clima" for `CLIMATE_SURVEY_MANAGE`.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Cycle hidden by RLS or missing | `404` | No existence leak across companies |
| Open a non-draft / close a non-open cycle | `409` | Stale screen; reload |
| Second open cycle (pre-check or `23505` on the partial index) | `409` | Close the current cycle first |
| Submission to a non-open cycle | `409` | Survey closed |
| Already answered (pre-check or `23505`) | `409`, transaction rolled back | "Você já respondeu" |
| Answers do not match the questions | `400` with `fieldErrors` keyed `items.N…` or `items` | Form error |
| Consumer on employee routes | `403` | — |
| Missing permission on management routes | `403` | Menu item hidden |

---

## Risks & Concerns

| Concern | Location | Impact | Mitigation |
| --- | --- | --- | --- |
| Participation and answers share one transaction, so both carry the same `xmin` | `modules/climate/routes.ts` (submission) | Someone with direct SQL access can join employee ↔ answers | Not mitigated (owner's same-transaction rule); reported. Options: purge participation at close, delayed batch writes |
| Physical row order (`ctid`) follows insertion order | answer and participation heaps | Same SQL-level actor can align the two tables by order | Not mitigated; same options |
| Five respondents who collude (four reveal their answers) expose the fifth | results | Inherent to any aggregate | Minimum per cut; results only after close |
| Free text identifies its author by content | answer `text` | Owner decision | UI warning; comments threshold; alphabetical order |
| `/api/admin/*` forces `INSTALLATION_CONFIGURE` | `apps/api/src/plugins/auth.ts:61` | Would override the new permission | Routes live under `/api/climate-surveys` |
| New tables missing from the tenancy list | `apps/api/test/tenancy.integration.test.ts` | CI failure | Same task adds them to `COMPANY_OWNED` and `clearDatabase` |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Answer grouping | None: one independent row per answered question | One person's answers cannot be reassembled into a fingerprint; respondents come from the participation count |
| Time on answers | None (not even a date) | Nothing to cross with request logs or participation |
| Results timing | Only `CLOSED` cycles | No differencing between reads |
| Comment order | Alphabetical, in `resultsOf` | Content-only order; insertion order would follow who answered first |
| Pure logic | `checkAnswers` and `resultsOf` in `answers.ts` | Unit-testable without a database |
| Close vs. in-flight submission | Submission `FOR SHARE`, close `FOR UPDATE` | A close waits for submissions in flight; later ones read `CLOSED` |
