# Project State & Decisions

## Decisions Log

### AD-001: UX Clarity for Anonymous Flow Codes (Opção A)
- **Date:** 2026-11-18
- **Status:** Approved
- **Context:** Confusion reported by contributors regarding the appearance of two distinct codes during anonymous ticket creation: the access key (`accessKey`) at account creation and the friendly tracking code (`trackingCode`) upon ticket submission.
- **Decision:** Retain the security model and backend contracts unchanged. `accessKey` remains the private single-use credential for consumer account login, and `trackingCode` remains the public case identifier. The frontend UI will clearly distinguish their roles: `accessKey` will be visually framed and labeled as "Chave Secreta de Acesso (Sua Senha de Retorno)", while `trackingCode` will be labeled as "Código de Acompanhamento (Protocolo do Chamado)". No backend contracts or database schemas will be modified.

## Decisions Log

### AD-002: Direct Ticket Assignment to Mediators (Assign To)
- **Date:** 2026-11-18
- **Status:** Approved
- **Context:** Managers and Administrators need to route and delegate complaints to specific mediators within their scope, but the UI only allowed self-assignment ("Assumir atendimento").
- **Decision:** Introduce `GET /api/company/assignees` bound to `TICKET_ASSIGN` or `STAFF_VIEW` permissions. It filters active staff by the caller's scope (Managers see their sector's mediators; Admins see all). In the UI, render an assignee picker in `TicketTriageActions` for users holding `TICKET_ASSIGN`, while keeping the quick self-assign option intact.

### AD-006: Compliance Denunciations Channel (`DENUNCIATION_VIEW` bit 20 & Auto-Routing)
- **Date:** 2026-11-28
- **Status:** Approved
- **Context:** `TicketType.DENUNCIA` shared visibility and intake behavior with regular complaints (`RECLAMACAO`), allowing any staff member with `TICKET_VIEW_ALL` to read confidential whistleblowing reports.
- **Decision:** Add `DENUNCIATION_VIEW` at bit 20 in `PERMISSION_BITS` (seeded on `ADMIN` and backfilled on existing `ADMIN` roles via migration `0015_denunciation_view_admin_backfill`). Gate `TICKET_VIEW_ALL` in `canReadTicket` and `readableTicketsCondition` so `DENUNCIA` requires `DENUNCIATION_VIEW` (unless explicitly assigned), reject assigning `DENUNCIA` to staff lacking `DENUNCIATION_VIEW` (`400`), auto-route `DENUNCIA` submissions to `category.defaultSectorId` when enabled (`status: 'ROUTED'` + `SYSTEM` `ROUTED` event), and expose a dedicated `/denunciar` intake page in `apps/web`.

### AD-008: LGPD-Safe CSV Export & Append-Only Audit Trail (`audit_log`)
- **Date:** 2026-11-28
- **Status:** Approved
- **Context:** Operational indicators already existed via `GET /api/reports/dashboard` and `/relatorios`, but managers and administrators lacked synchronous CSV export and an immutable LGPD audit trail for sensitive exports and administrative role/employee changes.
- **Decision:** Add `audit_log` with composite FK `(company_id, employee_id)` and `company_isolation` RLS (migrations `0016_audit_log` and `0017_audit_log_rls`), `GET /api/reports/export` (`REPORT_EXPORT`, UTF-8 BOM, RFC 4180 + formula-injection neutralization, 10,000-row cap, zero consumer PII, `DENUNCIA` excluded without `DENUNCIATION_VIEW`, `SECTOR`-scoped enforcement), `GET /api/admin/audit` (`INSTALLATION_CONFIGURE`), transactional `recordAuditEvent` hooks on `PATCH /api/admin/roles/:id`, `PUT /api/admin/roles/:id/permissions`, `POST/PATCH /api/admin/employees` (whitelisted non-PII metadata, never CPF), and a gated "Exportar CSV" action on `ReportsPage`.

### AD-005: Formal Ticket State Machine, 10-Day SLA Deadlines & Reopen (`ticket-state-machine-sla`)
- **Date:** 2026-11-28
- **Status:** Approved
- **Context:** Ticket transitions were validated ad hoc across handlers, there were no persisted SLA deadlines (`first_response_due_at`, `reply_due_at`, `first_responded_at`), and resolved tickets could not be reopened before closure.
- **Decision:** Introduce a formal 7-state transition matrix (`modules/tickets/state-machine.ts`) where `CLOSED` is irreversible, add `POST /api/tickets/:id/reopen` (`RESOLVED → IN_SERVICE`, permitted to the consumer owner or staff holding `TICKET_ASSIGN`), persist 10-calendar-day SLA deadlines with backfill via migration `0018_ticket_sla_deadlines`, stamp `first_responded_at` on the first staff reply, and render `SlaBadge` and `ReopenTicketPanel` in `apps/web`.

### AD-009: Anonymous-to-Identified Account Upgrade (`POST /api/auth/upgrade`)
- **Date:** 2026-11-28
- **Status:** Approved
- **Context:** PR #32 unified the anonymous consumer flow around a single tracking code and one ticket, leaving only the ability for an authenticated anonymous consumer to attach permanent credentials without losing ticket history.
- **Decision:** Add `UpgradeAnonymousRequest` in `@residencia/contracts` and `POST /api/auth/upgrade` (authenticated + CSRF, `403` for staff, `409` for already-identified consumers or duplicate email). `upgradeAnonymousConsumer` atomically sets `name`, normalized `email`, and Argon2id `password_hash` with optimistic locking (`version`), clears `key_selector`/`key_verifier_hash` so the old anonymous access key is immediately revoked (`401` on reuse), rotates the Redis session via `signIn`, and exposes `UpgradeAccountForm` on `/reclamacoes` (`MyTicketsPage`).

## Handoff Snapshot
- **Current Branch:** `feat/anonymous-account-upgrade`
- **Active Feature:** All 4 planned features completed (`2.1`, `2.2`, `2.3`, `2.4`)
- **Completed:**
  - `2.1` `compliance-denunciations` (`feat/compliance-denunciations`): `DENUNCIATION_VIEW` bit 20 + backfill `0015`, confidentiality in `access.ts`/`assign`, auto-routing, and `/denunciar`.
  - `2.2` `reports-audit-lgpd` (`feat/reports-audit-lgpd`): `audit_log` + RLS `0016`/`0017`, `GET /api/reports/export` (LGPD-safe CSV), `GET /api/admin/audit`, admin audit hooks, and CSV export UI.
  - `2.3` `ticket-state-machine-sla` (`feat/ticket-state-machine-sla`): formal state machine, SLA deadlines `0018`, `POST /api/tickets/:id/reopen`, `SlaBadge`, and `ReopenTicketPanel`.
  - `2.4` `anonymous-account-upgrade` (`feat/anonymous-account-upgrade`): `UpgradeAnonymousRequest`, `POST /api/auth/upgrade` with key revocation and session rotation, and `UpgradeAccountForm` in `MyTicketsPage`.
- **Next Step:** Review and merge the 4 stacked PRs in order (`2.1` → `2.2` → `2.3` → `2.4`) into `main`.
