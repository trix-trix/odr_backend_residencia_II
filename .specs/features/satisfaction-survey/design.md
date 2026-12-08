# Satisfaction Survey Design

**Spec**: `.specs/features/satisfaction-survey/spec.md`
**Status**: Approved

---

## Architecture Overview

Introduce `apps/api/src/modules/surveys/` backed by 4 company-owned tables (`survey`, `survey_question`, `survey_submission`, `survey_answer`) with composite FKs and `company_isolation` RLS. Each company has at most one `OPEN` `SATISFACTION` survey at a time (enforced by a partial unique index); updating it closes the previous template and inserts a fresh `OPEN` survey so historical answers never lose question context.

```mermaid
flowchart TD
    AdminWeb["apps/web Admin Survey Config"] -->|GET/PUT /api/admin/surveys/satisfaction| Routes["modules/surveys/routes.ts"]
    ConsumerWeb["apps/web Ticket Detail Survey Card"] -->|GET/POST /api/tickets/:id/survey| Routes
    Routes --> Service["modules/surveys/service.ts"]
    Service --> DB["PostgreSQL (survey, survey_question, survey_submission, survey_answer + RLS)"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| Survey Zod schemas | `packages/contracts/src/surveys.ts` | Reuse `SurveyResponse`, `CreateSurveyRequest`, `SubmitSurveyRequest`, `SubmitSurveyResponse`; add `TicketSurveyStatusResponse` |
| `canReadTicket` | `apps/api/src/modules/tickets/access.ts` | Verify ticket readability before returning `404` vs `403`/`409` |
| `withCompany` & RLS pattern | `apps/api/src/db/index.ts`, `drizzle/0006_notification_rls.sql` | Wrap all queries in `withCompany` and apply `company_isolation` to all 4 tables |

### Integration Points

| System | Integration Method |
| --- | --- |
| `apps/api/src/db/schema.ts` | Add `survey`, `surveyQuestion`, `surveySubmission`, `surveyAnswer` tables |
| `apps/api/src/app.ts` | Register `surveyRoutes` |
| `packages/contracts/src/surveys.ts` | Add `TicketSurveyStatusResponse` (`{ answered: boolean, answeredOn: string | null, survey: SurveyResponse }`) |
| `apps/web/src/features/surveys/` | New feature folder for API client, consumer `TicketSurveyCard`, and admin `SatisfactionSurveyEditor` |

---

## Data Models

- **`survey`**: `id`, `version`, `company_id`, `type` (`SATISFACTION | CLIMATE`), `title`, `status` (`DRAFT | OPEN | CLOSED`), `anonymous`, `published_at`, `closed_at`, `created_at`. Partial unique index `(company_id) WHERE type = 'SATISFACTION' AND status = 'OPEN'`.
- **`survey_question`**: `id`, `version`, `company_id`, `survey_id`, `position`, `prompt`, `answer_type` (`SCORE | CHOICE | TEXT`), `required`, `score_min`, `score_max`, `choices` (`jsonb`), `UNIQUE (company_id, survey_id, position)`.
- **`survey_submission`**: `id`, `version`, `company_id`, `survey_id`, `ticket_id`, `submitted_at`, `UNIQUE (company_id, ticket_id)`.
- **`survey_answer`**: `id`, `version`, `company_id`, `submission_id`, `question_id`, `numeric_value`, `text_value`, `UNIQUE (company_id, submission_id, question_id)`, `CHECK ((numeric_value IS NOT NULL) <> (text_value IS NOT NULL))`.

All 4 tables include `company_id`, composite `(company_id, id)` FKs, `GRANT ... TO residencia_app`, and `company_isolation` RLS.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Ticket still open (not `RESOLVED` or `CLOSED`) | `409 Conflict` | Survey only available post-resolution |
| Duplicate submission (`23505` on `(company_id, ticket_id)`) | `409 Conflict` | Prevents double submission |
| Invalid answer (missing required, out-of-range score, invalid choice, unknown `questionId`) | `400 Bad Request` | Clear field validation error |
| Staff calling `POST /api/tickets/:id/survey` | `403 Forbidden` | Only consumer responds |
| Ticket belongs to another consumer or company | `404 Not Found` | Zero existence leakage |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| Lazy seeding default survey on concurrent first reads could hit partial unique index (`23505`) | `modules/surveys/service.ts` | Concurrent first `GET` could fail with 500 | Use `onConflictDoNothing` or advisory lock per company when lazily seeding the default `OPEN` `SATISFACTION` survey |
| New tables without RLS fail `tenancy.integration.test.ts` | `apps/api/test/tenancy.integration.test.ts:226` | CI failure | Ship custom RLS migration for all 4 tables in T2 |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Versioning survey templates on admin edit | Close old `OPEN` survey (`CLOSED`) and insert new `OPEN` survey in one transaction | Guarantees historical answers always match the exact questions shown to the consumer |
