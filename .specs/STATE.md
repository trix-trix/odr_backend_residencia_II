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

## Handoff Snapshot
- **Current Branch:** `feat/ticket-assign-to-mediator`
- **Active Feature:** `ticket-assignment` (Concluída e verificada)
- **Completed:** T1 (Contracts: AssigneeOption & AssigneeList), T2 (API: GET /api/company/assignees + testes de integração), T3 (Web: useAssignees + client), T4 (Web: AssigneePicker no TicketTriageActions + testes unitários).
- **Validation:** `.specs/features/ticket-assignment/validation.md` VERDICT: PASS (327 testes de API e 665 testes web passando).
- **Next Step:** Pronto para push e abertura de Pull Request na `main`.
