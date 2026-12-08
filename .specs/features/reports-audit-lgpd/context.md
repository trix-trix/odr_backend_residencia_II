# Reports, KPIs, and LGPD Audit Trail Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/reports-audit-lgpd/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deliver scoped operational analytics endpoints (`tickets`, `categories`, `satisfaction`, `kpis`), synchronous LGPD-safe CSV export (`GET /api/reports/export`), an append-only `audit_log` table with RLS (`GET /api/admin/audit`) hooked into exports and admin staff/role changes, and the `/administracao/relatorios` dashboard in `apps/web`.

---

## Implementation Decisions

### Export Format & Delivery
- Synchronous UTF-8 (with BOM) CSV download via `GET /api/reports/export`, capped at 10,000 rows, with CSV formula-injection neutralization and zero consumer PII (no CPF/email).
- PDF export and async background export jobs are explicitly out of scope for now.

### Dashboard Visualization
- `/administracao/relatorios` includes KPI cards (Total, TMA 1ª resposta, TMA resolução, Taxa de acordo, Satisfação), 7/30/90-day quick filters, lightweight SVG/CSS bar charts, and a CSV export button.

### Scope & Confidentiality
- `SECTOR`-scoped managers only see and export their own sector.
- `DENUNCIA` rows are excluded from CSV details unless the caller holds `DENUNCIATION_VIEW`.

### Agent's Discretion
- Exact SQL aggregation structure (PostgreSQL `AVG(EXTRACT(EPOCH FROM ...))` and `GROUP BY`) and lightweight SVG/CSS bar chart styling in `apps/web`.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- Existing analytics contracts: `packages/contracts/src/analytics.ts`
- Existing audit contracts: `packages/contracts/src/audit.ts`
- Admin routes to audit: `apps/api/src/modules/roles/routes.ts`, `apps/api/src/modules/employees/routes.ts`

---

## Deferred Ideas

- PDF report export and async S3 download links (`ExportResponse` / `ExportStatusResponse`).
- `CLIMATE` survey analytics once climate surveys are built.
