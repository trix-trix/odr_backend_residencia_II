# Satisfaction Survey Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/satisfaction-survey/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deliver dynamic, admin-configurable post-resolution satisfaction surveys (`survey`, `survey_question`, `survey_submission`, `survey_answer` with RLS), default 3-score + 1-comment seeding, consumer read/submit endpoints (`GET/POST /api/tickets/:id/survey`), admin configuration endpoints (`GET/PUT /api/admin/surveys/satisfaction`), and web UI components.

---

## Implementation Decisions

### Survey Optionality
- Satisfaction surveys are **optional**: staff may close a `RESOLVED` ticket without waiting for a survey response.
- Consumers may submit their single response while the ticket is either `RESOLVED` or `CLOSED`.

### Dynamic Questionnaire Model
- Uses the full `packages/contracts/src/surveys.ts` model (`SCORE`, `CHOICE`, `TEXT`) backed by `survey`, `survey_question`, `survey_submission`, and `survey_answer`.
- Replacing a company's satisfaction survey closes the previous template (`CLOSED`) and creates a new `OPEN` template so historical answers remain bound to the exact questions shown.

### Agent's Discretion
- Default Portuguese wording for the 3 seeded score questions (agilidade, clareza, qualidade da resolução/mediação) and optional comment prompt.
- Component layout of the consumer survey card inside the ticket detail screen.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- Existing contracts: `packages/contracts/src/surveys.ts`
- RLS migration pattern: `apps/api/drizzle/0006_notification_rls.sql`

---

## Deferred Ideas

- Company-wide anonymous `CLIMATE` surveys for employees (reuses the same schema later).
- Satisfaction score averages and charts in admin reports (Feature 6 `reports-audit-lgpd`).
