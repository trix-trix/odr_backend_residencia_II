# Reports, KPIs, and LGPD Audit Trail Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/reports-audit-lgpd/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `packages/contracts/src/analytics.ts`, `apps/api/test/tenancy.integration.test.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Contracts & CSV Formatter | unit | `KpisReportResponse`, `AuditLogPage`, and CSV escaping + formula-injection neutralization | `apps/api/test/modules/reports/csv.test.ts` | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- csv.test.ts` |
| `audit_log` Migration & RLS | integration | Table + composite FK + `company_isolation` RLS verified in PostgreSQL | `apps/api/test/tenancy.integration.test.ts` | `pnpm --filter @residencia/api test -- tenancy.integration.test.ts` |
| Analytics, Export & Audit Routes | integration | All 4 analytics routes, `SECTOR` vs `INSTALLATION` scope, CSV BOM/escaping/row-cap/no-PII, `DENUNCIA` exclusion, admin audit hooks, and cross-tenant isolation | `apps/api/test/reports.integration.test.ts` | `pnpm --filter @residencia/api test -- reports.integration.test.ts` |
| Web `/administracao/relatorios` | unit | KPI cards, 7/30/90d filters, charts, empty state, and `REPORT_EXPORT` button | `apps/web/src/features/reports/*.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After contract/CSV/web unit changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- csv.test.ts && pnpm --filter @residencia/web test` |
| Full | After API/DB integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Contracts, `audit_log` Schema & RLS

Add KPI/audit contracts, `audit_log` table + RLS migration, and pure CSV sanitizer.

```
T1 → T2
```

### Phase 2: Analytics, CSV Export & Audit Hooks API

Implement scoped analytics endpoints, CSV export with audit logging, admin mutation audit hooks, and `GET /api/admin/audit`.

```
T3 → T4 → T5
```

### Phase 3: Web Reports Dashboard & Full Verification

Build `/administracao/relatorios`, record `AD-008`, and run full monorepo build gate.

```
T6 → T7
```

---

## Task Breakdown

### T1: Add KPI/Audit contracts and pure CSV sanitizer with unit tests

**What**: Add `KpisReportResponse` in `packages/contracts/src/analytics.ts` and `AuditAction`/`AuditLogEntry`/`AuditLogQuery`/`AuditLogPage` in `packages/contracts/src/audit.ts`, plus `apps/api/src/modules/reports/csv.ts` (UTF-8 BOM, RFC 4180 quoting, formula-injection neutralization) with unit tests.
**Where**: `apps/api/src/modules/reports/csv.ts`
**Depends on**: None
**Reuses**: `packages/contracts/src/analytics.ts`, `packages/contracts/src/audit.ts`
**Requirement**: REP-02, REP-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Contracts compile cleanly
- [ ] `csv.test.ts` verifies BOM, commas/quotes/newlines, and neutralization of `=`, `+`, `-`, `@` prefixes
- [ ] Quick gate passes: `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- csv.test.ts`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(reports): add kpi/audit contracts and safe csv serializer`

---

### T2: Add audit_log table, migration, and RLS policies with tenancy tests

**What**: Define `auditLog` in `apps/api/src/db/schema.ts`, generate Drizzle migration + custom `company_isolation` RLS migration for `audit_log`, and verify `tenancy.integration.test.ts`.
**Where**: `apps/api/src/db/schema.ts`
**Depends on**: T1
**Reuses**: `apps/api/drizzle/0006_notification_rls.sql`
**Requirement**: REP-01

**Tools**:

- MCP: NONE
- Skill: `supabase-postgres-best-practices`

**Done when**:

- [ ] `pnpm --filter @residencia/api db:check` passes
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- tenancy.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(db): add audit_log table, migration, and rls policy`

---

### T3: Implement scoped analytics & KPIs endpoints with integration tests

**What**: Implement `GET /api/reports/tickets`, `/api/reports/categories`, `/api/reports/satisfaction`, and `/api/reports/kpis` in `apps/api/src/modules/reports/`, register `reportRoutes` in `app.ts`, enforce `REPORT_VIEW` and `AccessScope`, and add integration tests in `apps/api/test/reports.integration.test.ts`.
**Where**: `apps/api/src/modules/reports/routes.ts`
**Depends on**: T2
**Reuses**: `packages/contracts/src/analytics.ts`, `apps/api/src/app.ts`
**Requirement**: REP-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] All 4 analytics endpoints enforce `REPORT_VIEW` (`403` otherwise) and `SECTOR` vs `INSTALLATION` scope
- [ ] Empty datasets return `0` counts and `null` averages (never `NaN`)
- [ ] `from > to` returns `400`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- reports.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(reports): add scoped analytics and kpis endpoints`

---

### T4: Implement synchronous CSV export and GET /api/admin/audit with integration tests

**What**: Add `GET /api/reports/export` (`REPORT_EXPORT`, 10,000-row cap, no PII, `DENUNCIA` excluded without `DENUNCIATION_VIEW`, logs `REPORT_EXPORTED`) and `GET /api/admin/audit` (`INSTALLATION_CONFIGURE`) with co-located integration tests in `reports.integration.test.ts`.
**Where**: `apps/api/src/modules/reports/service.ts`
**Depends on**: T3
**Reuses**: `apps/api/src/modules/reports/csv.ts`, `apps/api/test/reports.integration.test.ts`
**Requirement**: REP-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] CSV export streams BOM UTF-8, excludes PII and unauthorized `DENUNCIA`, rejects > 10,000 rows with `400`, and records `REPORT_EXPORTED`
- [ ] `GET /api/admin/audit` paginates company-isolated audit entries (`403` for non-admins)
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- reports.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(reports): add lgpd-safe csv export and admin audit listing`

---

### T5: Wire recordAuditEvent into admin role and employee mutations with integration tests

**What**: Call `recordAuditEvent` inside existing transactions of `modules/roles/routes.ts` (`PATCH`, `PUT .../permissions`) and `modules/employees/routes.ts` (`POST`, `PATCH`) with whitelisted non-PII metadata (never CPF), and verify entries via `GET /api/admin/audit` in `reports.integration.test.ts`.
**Where**: `apps/api/src/modules/reports/audit.ts`
**Depends on**: T4
**Reuses**: `apps/api/src/modules/roles/routes.ts`, `apps/api/src/modules/employees/routes.ts`
**Requirement**: REP-01

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Role updates, permission replacements, and employee creates/updates atomically write `audit_log` rows without CPF
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- reports.integration.test.ts admin-staff.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(audit): record lgpd audit events for admin role and employee changes`

---

### T6: Build /administracao/relatorios dashboard in apps/web with unit tests

**What**: Create `apps/web/src/features/reports/` API client, KPI cards, 7/30/90-day period filters, lightweight SVG/CSS status & category bar charts, and CSV export button on `/administracao/relatorios`, with unit tests.
**Where**: `apps/web/src/features/reports/components/reports-dashboard.tsx`
**Depends on**: T5
**Reuses**: `packages/contracts/src/analytics.ts`, admin layout & route guards
**Requirement**: REP-04

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] Dashboard renders KPI cards, period filter buttons (7/30/90d), accessible charts, and gated CSV export button
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add admin reports, kpis dashboard, and csv export`

---

### T7: Record AD-008 and run full monorepo verification gate

**What**: Record `AD-008` (scoped analytics, synchronous LGPD-safe CSV export, and append-only `audit_log`) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T6
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: REP-01, REP-03

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-008` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-008 for reports, kpis, and lgpd audit trail`

---

## Phase Execution Map

```
Phase 1 → Phase 2 → Phase 3

T1 → T2 → T3 → T4 → T5 → T6 → T7
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Contracts & CSV sanitizer + tests | `csv.ts` + contracts + unit tests | ✅ Granular |
| T2: `audit_log` schema + migration + RLS | Schema + SQL migration + tenancy test | ✅ Granular |
| T3: Scoped analytics & KPIs + tests | 4 read routes + integration tests | ✅ Granular |
| T4: CSV export & admin audit list + tests | 2 routes + integration tests | ✅ Granular |
| T5: Admin mutation audit hooks + tests | `audit.ts` wiring + integration tests | ✅ Granular |
| T6: Web reports dashboard + tests | Dashboard component + unit tests | ✅ Granular |
| T7: AD-008 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| --- | --- | --- | --- |
| T1 | None | Start of Phase 1 | ✅ Match |
| T2 | T1 | T1 → T2 | ✅ Match |
| T3 | T2 | T2 → T3 | ✅ Match |
| T4 | T3 | T3 → T4 | ✅ Match |
| T5 | T4 | T4 → T5 | ✅ Match |
| T6 | T5 | T5 → T6 | ✅ Match |
| T7 | T6 | T6 → T7 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Contracts & CSV Formatter | unit | unit | ✅ OK |
| T2 | `audit_log` Migration & RLS | integration | integration | ✅ OK |
| T3 | Analytics & KPIs Routes | integration | integration | ✅ OK |
| T4 | CSV Export & Audit Routes | integration | integration | ✅ OK |
| T5 | Admin Mutation Audit Hooks | integration | integration | ✅ OK |
| T6 | Web `/administracao/relatorios` | unit | unit | ✅ OK |
| T7 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
