# Reports, KPIs, and LGPD Audit Trail Specification

## Problem Statement

Managers and administrators currently have no operational metrics (ticket totals, average first-response and resolution times, mediation agreement rate, satisfaction average, sector volume), no CSV export for filtered tickets, and no append-only LGPD audit trail tracking sensitive data exports or administrative permission changes. `packages/contracts/src/analytics.ts` defines planned report shapes, but no API routes, audit table, or reporting UI exist.

## Goals

- [ ] Implement scoped analytics endpoints (`GET /api/reports/tickets`, `/api/reports/categories`, `/api/reports/satisfaction`, `/api/reports/kpis`) enforcing `REPORT_VIEW` and `AccessScope` (`SECTOR` vs `INSTALLATION`).
- [ ] Implement synchronous, LGPD-safe CSV export (`GET /api/reports/export`) enforcing `REPORT_EXPORT`, `AccessScope`, CSV formula-injection escaping, a 10,000-row cap, and automatic audit logging.
- [ ] Persist an append-only `audit_log` table (`company_id`, composite FK, `company_isolation` RLS) recording every report export and every administrative role/employee/permission change, readable via `GET /api/admin/audit` (`INSTALLATION_CONFIGURE`).
- [ ] Build `/administracao/relatorios` in `apps/web` with KPI cards, 7/30/90-day period filters, lightweight charts, and CSV download button.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| PDF report generation and async S3 export jobs | Confirmed product decision: synchronous UTF-8 CSV covers current needs; PDF/async jobs deferred |
| Climate survey reporting (`CLIMATE`) | Climate surveys are out of scope for Feature 5; `CLIMATE` report deferred until climate surveys exist |
| Exporting raw consumer PII (CPF, email) or `DENUNCIA` details without `DENUNCIATION_VIEW` | Prohibited by LGPD minimization and Feature 4 confidentiality rules |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Export delivery mechanism | Synchronous UTF-8 (with BOM) CSV download via `GET /api/reports/export`, capped at 10,000 rows, with CSV formula-injection neutralization | Confirmed by user; zero extra infra and Excel-friendly | y |
| Reporting UI level | `/administracao/relatorios` with KPI cards (Total, TMA 1ª resposta, TMA resolução, Taxa de acordo, Satisfação), 7/30/90d quick filters, lightweight SVG/CSS bar charts, and CSV export button | Confirmed by user; zero heavy chart bundle bloat | y |
| `SECTOR`-scoped manager visibility | Managers with `REPORT_VIEW`/`REPORT_EXPORT` at `SECTOR` scope always have queries/exports forced to `sectorId = account.sectorId` (ignoring or rejecting other `sectorId` query filters with `403`) | Enforces `AGENTS.md` `AccessScope` rule on services | y |
| `DENUNCIA` handling in reports & CSV | `DENUNCIA` counts appear in aggregate totals (`TicketsReportResponse.total` / `byStatus`), while CSV exports exclude `DENUNCIA` rows unless the caller holds `DENUNCIATION_VIEW` | Preserves Feature 4 confidentiality and `analytics.ts` contract comment | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | All report queries validate `from`, `to` (`from <= to`), UUIDs, and enums via `@residencia/contracts`; CSV export enforces max 10,000 rows (`400` or truncated header warning if exceeded — return `400` asking to narrow date range when > 10,000 rows). |
| Failure / partial-failure states | Admin mutations (role/employee/permission changes) write the `audit_log` row inside the same `withCompany` transaction so audited changes never commit without an audit record. |
| Idempotency / retry / duplicate handling | Read/export endpoints are idempotent; each export intentionally appends a new `audit_log` entry recording who exported what and when. |
| Auth boundaries & rate limits | Analytics routes require `REPORT_VIEW`; export requires `REPORT_EXPORT`; `/api/admin/audit` requires `INSTALLATION_CONFIGURE`. Consumers and unauthorized staff receive `403`. All queries run inside `withCompany` with RLS. |
| Concurrency / ordering | `audit_log` is append-only ordered by `(created_at DESC, id DESC)`; no mutable state or version conflicts. |
| Data lifecycle / expiry | `audit_log` rows are immutable (no UPDATE/DELETE routes) for LGPD accountability. |
| Observability | `audit_log` stores `action` (`REPORT_EXPORTED`, `ROLE_PERMISSIONS_UPDATED`, `ROLE_UPDATED`, `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`), `employeeId`, `targetType`, `targetId`, and sanitized `metadata` JSONB (never storing passwords, keys, or CPFs). |
| External-dependency failure | N/A because aggregations and CSV generation run directly against PostgreSQL. |
| State-transition integrity | N/A for read-only reports and append-only audit log. |

---

## User Stories

### P1: Scoped Analytics & Operational KPIs API ⭐ MVP

**User Story**: As a manager or administrator, I want aggregated ticket metrics (status counts, period trend, categories, TMA, agreement rate, satisfaction average, sector volume) scoped to my permissions so that I can evaluate ODR performance accurately.

**Why P1**: Core management visibility required for institutional ODR reporting.

**Acceptance Criteria**:

1. WHEN a staff member with `REPORT_VIEW` calls `GET /api/reports/tickets`, `GET /api/reports/categories`, `GET /api/reports/satisfaction`, or `GET /api/reports/kpis` with optional `from`, `to`, `sectorId`, `categoryId`, `status`, `type` THEN the system SHALL return `200` with aggregated results strictly bounded to the request company and the caller's `AccessScope`.
2. WHILE the caller's `AccessScope` is `SECTOR` (or `FILIAL`), IF the caller passes a `sectorId` different from `account.sectorId` THEN the system SHALL return `403 Forbidden`; if omitted, the system SHALL automatically filter to `account.sectorId`.
3. WHEN `GET /api/reports/kpis` runs THEN the system SHALL compute `avgFirstResponseHours` (from `firstRespondedAt - createdAt`), `avgResolutionHours` (from `resolvedAt - createdAt`), `agreementRate` (percentage of closed mediations with `EFFECTIVE` agreement), `satisfactionAverage`, and `bySector` counts.
4. IF a consumer or staff member without `REPORT_VIEW` calls any `/api/reports/*` route THEN the system SHALL return `403 Forbidden`.

**Independent Test**: Seed tickets across two sectors and two companies, call all 4 analytics endpoints as Admin (sees both sectors of own company only) and as Sector Manager (sees own sector only, `403` on other sector).

---

### P1: LGPD-Safe CSV Export & Audit Trail ⭐ MVP

**User Story**: As an administrator or manager, I want to export filtered tickets as CSV while automatically logging every export and administrative permission change in an immutable LGPD audit trail so that compliance and accountability are guaranteed.

**Why P1**: Required for external reporting and LGPD auditability.

**Acceptance Criteria**:

1. WHEN a staff member with `REPORT_EXPORT` calls `GET /api/reports/export` with valid filters THEN the system SHALL return `200` (`Content-Type: text/csv; charset=utf-8`, UTF-8 BOM, `Content-Disposition: attachment`) containing only scoped, non-PII ticket columns (`trackingCode`, `type`, `status`, `priority`, `categoryName`, `sectorName`, `createdAt`, `firstRespondedAt`, `resolvedAt`, `closedAt`), neutralize formula-injection prefixes (`=`, `+`, `-`, `@`), exclude `DENUNCIA` rows if caller lacks `DENUNCIATION_VIEW`, and append a `REPORT_EXPORTED` row to `audit_log`.
2. IF a CSV export matches more than `10000` rows THEN the system SHALL return `400 Bad Request` instructing the user to narrow the filter range.
3. WHEN an administrator updates a role (`PATCH /api/admin/roles/:id`), replaces role permissions (`PUT /api/admin/roles/:id/permissions`), or creates/updates an employee (`POST/PATCH /api/admin/employees`) THEN the system SHALL append an immutable `audit_log` entry in the same transaction without storing CPFs or secrets.
4. WHEN an administrator (`INSTALLATION_CONFIGURE`) calls `GET /api/admin/audit` THEN the system SHALL return `200` with a paginated `AuditLogPage` ordered newest-first, isolated by `company_isolation` RLS.

**Independent Test**: Export CSV as manager (verify BOM, formula escaping, no `DENUNCIA`, no CPF/email, and `REPORT_EXPORTED` audit entry), update role permissions as admin, and read both entries via `GET /api/admin/audit`.

---

### P2: Admin Reports & KPI Dashboard in `apps/web`

**User Story**: As a manager or administrator, I want a `/administracao/relatorios` screen with KPI cards, quick 7/30/90-day filters, lightweight charts, and a CSV export button so that I can inspect performance and export spreadsheets from the browser.

**Why P2**: Surfaces the analytics and export endpoints in the existing admin navigation.

**Acceptance Criteria**:

1. WHEN an authorized user (`REPORT_VIEW`) opens `/administracao/relatorios` THEN the UI SHALL display KPI cards (Total de chamados, TMA 1ª resposta, TMA resolução, Taxa de acordo, Média de satisfação), period selector (7, 30, 90 dias), and lightweight bar charts by status and category.
2. WHERE the user holds `REPORT_EXPORT`, WHEN they click "Exportar CSV" THEN the UI SHALL trigger the scoped CSV download from `GET /api/reports/export`.

**Independent Test**: Render `/administracao/relatorios` in Vitest/Testing Library with mocked analytics responses and verify KPI values, period filter refetch, and export button visibility/action.

---

## Edge Cases

- IF `from > to` in any report query THEN the system SHALL return `400 Bad Request`.
- IF a company has zero tickets, zero mediations, or zero survey answers in the selected range THEN `GET /api/reports/kpis` and `/satisfaction` SHALL return `0` counts and `null` averages (never `NaN` or division-by-zero 500).
- IF a ticket problem or category name begins with `=cmd|...` or `+1+1` THEN CSV export SHALL prefix the cell safely so spreadsheet applications treat it as plain text.
- IF a caller from Company B queries `GET /api/reports/*` or `GET /api/admin/audit` THEN RLS SHALL return zero records from Company A.

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| REP-01 | P1: `audit_log` Schema, Migration, RLS & Admin Mutation Hooks | Design | Pending |
| REP-02 | P1: Scoped Analytics & KPIs Endpoints (`GET /api/reports/*`) | Design | Pending |
| REP-03 | P1: Synchronous LGPD-Safe CSV Export (`GET /api/reports/export`) & `GET /api/admin/audit` | Design | Pending |
| REP-04 | P2: `/administracao/relatorios` Dashboard & Export UI in `apps/web` | Design | Pending |

**Coverage:** 4 total, 4 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] `audit_log` enforces composite FK and `company_isolation` RLS (`tenancy.integration.test.ts` passes).
- [ ] All 4 analytics endpoints + CSV export + `GET /api/admin/audit` enforce `AccessScope`, `REPORT_VIEW`/`REPORT_EXPORT`/`INSTALLATION_CONFIGURE`, and LGPD privacy rules.
- [ ] `/administracao/relatorios` renders KPIs, period filters, charts, and CSV export cleanly.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
