# Reports, KPIs, and LGPD Audit Trail Design

**Spec**: `.specs/features/reports-audit-lgpd/spec.md`
**Status**: Approved

---

## Architecture Overview

Add an append-only `audit_log` table with `company_isolation` RLS and a shared helper `recordAuditEvent(tx, companyId, entry)` called by both admin staff/role mutations and CSV exports. Introduce `apps/api/src/modules/reports/` for scoped SQL aggregations (`tickets`, `categories`, `satisfaction`, `kpis`), synchronous CSV serialization with formula-injection neutralization, and `GET /api/admin/audit`. Connect `apps/web/src/features/reports/` to `/administracao/relatorios`.

```mermaid
flowchart TD
    Web["apps/web /administracao/relatorios"] -->|GET /api/reports/* & /export| Reports["modules/reports/routes.ts"]
    WebAudit["Admin Audit Consumer"] -->|GET /api/admin/audit| Reports
    Reports --> Agg["modules/reports/service.ts (SQL aggregations + CSV)"]
    Agg --> Audit["modules/reports/audit.ts (recordAuditEvent)"]
    Admin["modules/roles + modules/employees"] --> Audit
    Audit --> DB["PostgreSQL audit_log (RLS company_isolation)"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| Analytics Zod schemas | `packages/contracts/src/analytics.ts` | Reuse `TicketsReportQuery`, `TicketsReportResponse`, `CategoriesReportResponse`, `SatisfactionReportResponse`; add `KpisReportResponse` and `AuditLogPage` |
| RLS migration template | `apps/api/drizzle/0006_notification_rls.sql` | Apply `GRANT` + `ENABLE ROW LEVEL SECURITY` + `company_isolation` to `audit_log` |
| Admin role & employee routes | `apps/api/src/modules/roles/routes.ts`, `employees/routes.ts` | Call `recordAuditEvent(tx, companyId, ...)` inside existing transactions |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/analytics.ts` & `audit.ts` | Add `KpisReportResponse`, `AuditAction`, `AuditLogEntry`, `AuditLogQuery`, `AuditLogPage` |
| `apps/api/src/db/schema.ts` + Drizzle migrations | Add `auditLog` table + custom RLS migration |
| `apps/api/src/app.ts` | Register `reportRoutes` |
| `apps/web/src/routes/` | Add `/administracao/relatorios` gated by `REPORT_VIEW` |

---

## Data Models

### `audit_log` table

```typescript
{
  id: uuid('id').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
  companyId: uuid('company_id').notNull(),
  employeeId: uuid('employee_id').notNull(),
  action: varchar('action', { length: 48, enum: values(AuditAction) }).notNull(),
  targetType: varchar('target_type', { length: 32 }).notNull(),
  targetId: uuid('target_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamptz('created_at').notNull(),
}
```

**Constraints & Indexes**:
- Composite FK: `(company_id, employee_id) -> employee`
- CHECK: `action` in `AuditAction.options` (`REPORT_EXPORTED`, `ROLE_UPDATED`, `ROLE_PERMISSIONS_UPDATED`, `EMPLOYEE_CREATED`, `EMPLOYEE_UPDATED`)
- Index: `(company_id, created_at DESC, id DESC)`

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| `from > to` date range | `400 Bad Request` | Clear filter validation message |
| `SECTOR`-scoped manager requests another `sectorId` | `403 Forbidden` | Enforces strict sector boundary |
| CSV export exceeds 10,000 rows | `400 Bad Request` | Asks user to narrow the date/status filters |
| Division by zero (0 tickets / 0 mediations / 0 surveys) | Return `null` averages and `0` counts | Clean empty-state rendering |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| CSV formula injection when a ticket/category text starts with `=`, `+`, `-`, `@` | `modules/reports/csv.ts` | Opening exported CSV in Excel could execute formulas | Neutralize leading `=`, `+`, `-`, `@`, `\t`, `\r` with a single quote prefix and unit-test thoroughly |
| Accidental PII leakage in `audit_log.metadata` | `modules/employees/routes.ts` | Logging raw request body would store employee CPF | Explicitly whitelist non-PII metadata keys (`roleId`, `sectorId`, `enabled`, `permissions`, `filters`, `rowCount`) |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Lightweight SVG/CSS charts vs. third-party chart library | Lightweight accessible SVG/CSS bar charts in `apps/web` | Keeps bundle size minimal, zero new npm dependencies, and deterministic in Vitest/jsdom |
