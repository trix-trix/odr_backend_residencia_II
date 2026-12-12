# Employee Climate Survey Validation

**Date**: 2026-12-11
**Spec**: `.specs/features/employee-climate-survey/spec.md`
**Diff range**: `62aa15e..HEAD` on `feat/employee-climate-survey` (62aa15e = `main`)
**Verifier**: standalone fresh-eyes pass run by the implementing session. No sub-agent: this run only spawns agents on the user's request, so author = verifier. The discrimination sensor compensates with mechanical evidence.

---

## Task Completion

| Task | Status | Notes |
| ---- | ------ | ----- |
| T1 | ✅ Done | `3d151fa` contracts |
| T2 | ✅ Done | `ffd6eb7` permission bit 21 + ADMIN backfill |
| T3 | ✅ Done | `cc800c4` tables, RLS, composite FKs |
| T4 | ✅ Done | `64a8cf1` cycle management + audit |
| T5 | ✅ Done | `c828912` answer once, anonymously |
| T6 | ✅ Done | `040e162` aggregated results |
| T7 | ✅ Done | `0c833e0` employee page (amended: the T8 build gate found two type errors the per-task check missed) |
| T8 | ✅ Done | `a66d8b6` management/results page |

---

## Spec-Anchored Acceptance Criteria

Test files: `I` = `apps/api/test/climate-surveys.integration.test.ts`, `U` = `apps/api/test/modules/climate/answers.test.ts`, `SP` = `apps/web/src/pages/climate-survey-page.test.tsx`, `AP` = `apps/web/src/pages/climate-admin-page.test.tsx`, `RL` = `apps/web/src/app/root-layout.test.tsx`.

### P1: Manage climate survey cycles (CLIM-03)

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --------- | -------------------- | ----------------------- | ------ |
| Create | `201`, `DRAFT`, 5 required 1–5 + 1 optional text, in order | `apps/api/test/climate-surveys.integration.test.ts:68` `expect(created).toMatchObject(…DRAFT…)`; `:81` prompts `toEqual`; `:89` `[position, answerType, required]` `toEqual` | ✅ PASS |
| Open | `200`, `OPEN`, `openedAt` set | `apps/api/test/climate-surveys.integration.test.ts:104` `toBe(200)`; `:106` `toBe('OPEN')`; `:107` `openedAt` not null | ✅ PASS |
| Close | `200`, `CLOSED`, `closedAt` set | `apps/api/test/climate-surveys.integration.test.ts:111`; `:113` `toBe('CLOSED')`; `:115` | ✅ PASS |
| Out-of-order transition | `409`, cycle unchanged | `apps/api/test/climate-surveys.integration.test.ts:121`–`:126` `toBe(409)`; `:132` status unchanged | ✅ PASS |
| Second open | `409` (also when two open at once) | `apps/api/test/climate-surveys.integration.test.ts:145` sorted `[200, 409]`; `:146` | ✅ PASS |
| Audit | exactly one entry per success, `climate_survey` + id | `apps/api/test/climate-surveys.integration.test.ts:157` actions `toEqual`; `:163` `toMatchObject({ targetType, targetId })` | ✅ PASS |
| List | `200`, newest first, respondents | `apps/api/test/climate-surveys.integration.test.ts:192`; `:194` `[id, respondents]` `toEqual` | ✅ PASS |
| No permission | `403` on management and results | `apps/api/test/climate-surveys.integration.test.ts:216`–`:221`; `:651` | ✅ PASS |

### P1: Answer the open cycle once, anonymously (CLIM-04, CLIM-05)

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --------- | -------------------- | ----------------------- | ------ |
| Current, unanswered | `{ survey: { id, title, questions }, answered: false }` | `apps/api/test/climate-surveys.integration.test.ts:292`–`:294` | ✅ PASS |
| Current, answered | `answered: true` | `apps/api/test/climate-surveys.integration.test.ts:311` | ✅ PASS |
| Current, none open | `{ survey: null, answered: false }` | `apps/api/test/climate-surveys.integration.test.ts:280` `toEqual` | ✅ PASS |
| Valid submission | `201` `{ surveyId, status: 'RECORDED' }`, 1 participation + 1 row per answer | `apps/api/test/climate-surveys.integration.test.ts:303`; `:305` `toStrictEqual`; `:306` `{ participation: 1, answers: 6 }` | ✅ PASS |
| Answer row shape | company, cycle, question, value only | `apps/api/test/climate-surveys.integration.test.ts:659` columns `toStrictEqual`; `:327` no value equals the employee id; `:335` no audit entry from the submission | ✅ PASS |
| Duplicate, incl. simultaneous | `409` for all but the first, one set kept | `apps/api/test/climate-surveys.integration.test.ts:312`–`:313`; `:345`–`:346` | ✅ PASS |
| Rollback | answers written, participation fails → answers rolled back | `apps/api/test/climate-surveys.integration.test.ts:366` `toBe(409)`; `:367` `{ participation: 1, answers: 0 }` | ✅ PASS |
| Draft or closed | `409`, nothing stored | `apps/api/test/climate-surveys.integration.test.ts:379`, `:385`, `:386`–`:387` | ✅ PASS |
| Mismatched answers | `400`, nothing stored | `apps/api/test/climate-surveys.integration.test.ts:424`, `:427`; `apps/api/test/modules/climate/answers.test.ts:50`–`:74` field errors | ✅ PASS |
| Out-of-range values | `400` | `apps/api/test/climate-surveys.integration.test.ts:442` | ✅ PASS |
| Empty optional text | no row | `apps/api/test/climate-surveys.integration.test.ts:456` `{ participation: 1, answers: 5 }`; `apps/api/test/modules/climate/answers.test.ts:39` | ✅ PASS |
| Consumer | `403` on both routes | `apps/api/test/climate-surveys.integration.test.ts:473`–`:474` | ✅ PASS |
| Other company | `404` | `apps/api/test/climate-surveys.integration.test.ts:487` | ✅ PASS |

### P1: Aggregated results with a minimum of respondents (CLIM-06)

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --------- | -------------------- | ----------------------- | ------ |
| Draft or open | `NOT_CLOSED`, count, every value null | `apps/api/test/climate-surveys.integration.test.ts:549`, `:552`, `:557`–`:559`; `apps/api/test/modules/climate/answers.test.ts:97` | ✅ PASS |
| Closed, < 5 | `INSUFFICIENT_DATA`, every value null | `apps/api/test/climate-surveys.integration.test.ts:567`–`:569`; `apps/api/test/modules/climate/answers.test.ts:102` | ✅ PASS |
| Closed, ≥ 5 | `AVAILABLE`, average to 2 decimals, count per score | `apps/api/test/climate-surveys.integration.test.ts:577`, `:580`; `apps/api/test/modules/climate/answers.test.ts:111`, `:131` (3.67) | ✅ PASS |
| Comments | sorted when ≥ 5, null when < 5 | `apps/api/test/climate-surveys.integration.test.ts:589`, `:605`; `apps/api/test/modules/climate/answers.test.ts:145`, `:162` | ✅ PASS |
| Nothing identifying | no employee/answer ids, no per-person rows or timestamps | `apps/api/test/climate-surveys.integration.test.ts:619` `not.toContain`; `:620`, `:624` exact key sets | ✅ PASS |
| Other company | `404` | `apps/api/test/climate-surveys.integration.test.ts:646` | ✅ PASS |

### P1: Permission and storage (CLIM-01, CLIM-02)

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --------- | -------------------- | ----------------------- | ------ |
| Bit 21, ADMIN, backfill | bit pinned, ADMIN holds it, migration adds it to ADMIN only | `apps/api/test/modules/permissions/permissions.test.ts:41`, `:73`–`:75`, `:81`; `apps/api/test/climate-permission-backfill.integration.test.ts:58` | ✅ PASS |
| Tables, RLS, grants | 4 tables with `company_isolation` + grant | `apps/api/test/tenancy.integration.test.ts:238` (list includes `:58`–`:61`), `:247` `{ rls: true, policies: '1' }`, `:250` | ✅ PASS |
| Composite FKs | cross-company rows rejected | `apps/api/test/tenancy.integration.test.ts:343`, `:351`, `:358`, `:370` constraint names | ✅ PASS |
| Uniqueness | one participation per employee/cycle; one `OPEN` per company | `apps/api/test/climate-surveys.integration.test.ts:685`, `:692` | ✅ PASS |

### P2: Web pages (CLIM-07, CLIM-08)

| Criterion | Spec-defined outcome | `file:line` + assertion | Result |
| --------- | -------------------- | ----------------------- | ------ |
| Answer form | labelled 1–5 radio groups, warning on free text, posts answers | `apps/web/src/pages/climate-survey-page.test.tsx:133` scale labels; `:160` posted payload `toEqual`; `:182` warning in `aria-describedby` | ✅ PASS |
| Answered | confirmation instead of form | `apps/web/src/pages/climate-survey-page.test.tsx:228`–`:230` | ✅ PASS |
| None open | says no survey is open | `apps/web/src/pages/climate-survey-page.test.tsx:236` | ✅ PASS |
| Required missing | error tied to the question, no API call | `apps/web/src/pages/climate-survey-page.test.tsx:205`, `:207`, `:209` | ✅ PASS |
| Management | list, create, open, close, results | `apps/web/src/pages/climate-admin-page.test.tsx:184`, `:207`, `:234`, `:246` | ✅ PASS |
| Hidden values | "Dados insuficientes" / after closing | `apps/web/src/pages/climate-admin-page.test.tsx:254`, `:271`, `:283` | ✅ PASS |
| Sidebar | employee: "Pesquisa de clima"; "Gestão do clima" only with the permission; consumer: neither | `apps/web/src/app/root-layout.test.tsx:372`, `:375`, `:383`, `:421`–`:422`; guards `apps/web/src/router/guards.test.ts:166`; route `apps/web/src/pages/climate-admin-page.test.tsx:292` | ✅ PASS |

**Status**: ✅ All ACs covered; no spec-precision gaps.

---

## Discrimination Sensor

Run in a temporary `git worktree` of `a66d8b6` under the session scratchpad, against its own test database (`residencia_sensor`) and Redis index 7, removed afterwards; real-tree `git status --porcelain` identical before and after. Control runs of every covering test set passed unmutated first (34, 15, 9, 7, 16 and 42 tests). An earlier attempt on the shared `residencia_test` database failed its control run (25, then 1, unrelated failures) and was discarded: another run in the floor was resetting the shared database and Redis.

| Mutation | File:line | Description | Killed? |
| -------- | --------- | ----------- | ------- |
| M1 | `apps/api/src/modules/climate/routes.ts:189` | answers inserted through `app.db`, outside the submission transaction | ✅ Killed (rollback + simultaneous-submission tests: answers 5 and 10 instead of 0 and 5) |
| M2 | `apps/api/src/modules/climate/routes.ts:176` | cycle read without `FOR SHARE` | ✅ Killed (close-in-flight test: the request never waited on the row lock) |
| M3 | `apps/api/src/modules/climate/answers.ts:82` | cycle minimum off by one (4 respondents shown) | ✅ Killed |
| M4 | `apps/api/src/modules/climate/answers.ts:81` | results shown while the cycle is open | ✅ Killed |
| M5 | `apps/api/src/modules/climate/answers.ts:127` | per-question minimum removed for scores | ✅ Killed |
| M6 | `apps/api/src/modules/climate/answers.ts:111` | comments shown below the minimum | ✅ Killed |
| M7 | `apps/api/src/modules/climate/answers.ts:115` | comments in storage order instead of alphabetical | ✅ Killed |
| M8 | `apps/api/src/modules/climate/routes.ts:318` | results route without `CLIMATE_SURVEY_MANAGE` | ✅ Killed (200 instead of 403) |
| M9 | `apps/api/src/modules/climate/routes.ts:120` | consumers allowed to answer | ✅ Killed (200 instead of 403) |
| M10 | `apps/api/src/modules/climate/routes.ts:211` | audit entry written for an individual submission | ✅ Killed |
| W1 | `apps/web/src/pages/climate-survey-page.tsx:130` | form posts with a required question unanswered | ✅ Killed |
| W2 | `apps/web/src/router/guards.ts:64` | `requireEmployee` lets consumers in | ✅ Killed |
| W3 | `apps/web/src/app/root-layout.tsx:85` | management menu item without the permission | ✅ Killed |
| W4 | `apps/web/src/features/climate/components/climate-results.tsx:57` | insufficient-data outcome not announced | ✅ Killed |
| W5 | `apps/web/src/pages/climate-admin-page.tsx:171` | open/close without confirmation | ✅ Killed |

**Sensor depth**: P0-full (anonymity, permission and data integrity), 15 manual behavior-level mutations.
**Result**: 15/15 killed - PASS ✅

---

## Code Quality

| Principle | Status |
| --------- | ------ |
| Minimum code | ✅ one route module, one pure helper module, two pages, one results component |
| Surgical changes | ✅ consumer surveys, `modules/ai` and `auth` untouched |
| No scope creep | ✅ no sector cut, no editable questions, no reopening |
| Matches patterns | ✅ `withCompany`, `config.access`, `recordAuditEvent`, `apiRequest`, page/test structure of `mediation-settings-admin-page` |
| Spec-anchored outcome check | ✅ |
| Per-layer coverage | ✅ pure helpers 1:1 with ACs; routes cover happy, edge and error paths |
| Every test maps to a requirement | ✅ |
| Documented guidelines followed | ✅ `CLAUDE.local.md` non-negotiables (RLS via `withCompany`, Zod contracts, server-side permission) |

---

## Edge Cases

- [x] Two employees answering at once: both `201` - `apps/api/test/climate-surveys.integration.test.ts:466`–`:467`
- [x] Close while a submission is in flight: the submission waits on the cycle lock, then gets `409` and stores nothing - `apps/api/test/climate-surveys.integration.test.ts:402`–`:403`. The other allowed order (submission commits first, close waits) has no dedicated test.
- [x] Two drafts opened at once: one `200`, one `409` - `apps/api/test/climate-surveys.integration.test.ts:145`
- [x] Employee who joins after the cycle opened can answer: every answering test signs the employee in after `openCycle()` - `apps/api/test/climate-surveys.integration.test.ts:300`–`:303`
- [x] Cycle id that is not a UUID: `400` - `apps/api/test/climate-surveys.integration.test.ts:496`–`:499`. **Gap found by this validation** (no test existed); fixed in `3c21fa4`, no production change needed.

---

## Gate Check

- **Gate command**: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` (build gate of `tasks.md`)
- **Result**: exit 0 on `3c21fa4`. Web: 1009 passed, 0 failed (113 files). API: 610 passed, 0 failed, 7 skipped (65 files passed, 1 skipped). Build: 3/3 packages.
- **Test count before feature**: API 550 passed + 7 skipped (measured before T1); web not measured before T1
- **Test count after feature**: API 610 passed + 7 skipped; web 1009
- **Delta**: API +60 new tests
- **Skipped tests**: the 7 API skips and the skipped file predate this feature (same counts in the baseline run)
- **Failures**: none
- Turbo replayed cached results for packages whose inputs had not changed since the previous green run (typecheck and lint 3/4 cached, test 1/3, build 2/3).

---

## Requirement Traceability Update

| Requirement | Previous Status | New Status |
| ----------- | --------------- | ---------- |
| CLIM-01 … CLIM-08 | Implementing | ✅ Verified |

---

## Summary

**Overall**: ✅ Ready

**Spec-anchored check**: 38/38 ACs matched the spec-defined outcome; 0 spec-precision gaps
**Sensor**: 15/15 mutations killed
**Gate**: exit 0 on `3c21fa4` (web 1009 passed; API 610 passed, 7 skipped)

**What works**: cycle management with audit, single anonymous submission (same transaction, rollback on a racing duplicate, cycle lock against a concurrent close), aggregated results only for closed cycles with at least 5 respondents (again per question), employee and management pages with the menu entries.

**Issues found**: one listed edge case (non-UUID id) had no test - fixed in `3c21fa4`. The per-task type check for `apps/web` had used `tsc --noEmit -p .`, which checks nothing there (references-only tsconfig); the T8 build gate caught two type errors in T7, fixed by amending T7 before anything left the floor.

**Residual risks (not test failures)**: answers and participation are inserted in one transaction, so they share the PostgreSQL `xmin`; anyone with direct SQL access can join them. Checked on the floor's PostgreSQL 18.7: `VACUUM FREEZE` keeps the original `xmin`, so the link does not fade; one bulk `UPDATE` of a cycle's answers in a single transaction removes it from live rows, while WAL and backups keep the original inserts. Homogeneous answers or collusion of k-1 respondents reveal an individual answer at k = 5. Free text can identify its author by content (UI warning only, as specified).

**Next steps**: orchestrator review and merge (no push, merge or PR from this floor).
