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

## Handoff Snapshot
- **Current Branch:** `feat/compliance-denunciations`
- **Active Feature:** `compliance-denunciations` (T1–T5 concluídas)
- **Completed:** T1 (`DENUNCIATION_VIEW` bit 20 + label + migration `0015`), T2 (sigilo em `canReadTicket`/`readableTicketsCondition`/`assign` + testes), T3 (auto-roteamento de `DENUNCIA` + testes), T4 (`/denunciar` + `DenunciationForm` + testes), T5 (`AD-006` + full gate).
- **Next Step:** Delta `reports-audit-lgpd` (exportação CSV + `audit_log` LGPD), depois delta `ticket-state-machine-sla` (SLA + `reopen`) e delta `anonymous-tracking` (`POST /api/auth/upgrade`).
