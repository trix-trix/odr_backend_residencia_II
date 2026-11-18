# Project State & Decisions

## Decisions Log

### AD-001: UX Clarity for Anonymous Flow Codes (Opção A)
- **Date:** 2026-11-18
- **Status:** Approved
- **Context:** Confusion reported by contributors regarding the appearance of two distinct codes during anonymous ticket creation: the access key (`accessKey`) at account creation and the friendly tracking code (`trackingCode`) upon ticket submission.
- **Decision:** Retain the security model and backend contracts unchanged. `accessKey` remains the private single-use credential for consumer account login, and `trackingCode` remains the public case identifier. The frontend UI will clearly distinguish their roles: `accessKey` will be visually framed and labeled as "Chave Secreta de Acesso (Sua Senha de Retorno)", while `trackingCode` will be labeled as "Código de Acompanhamento (Protocolo do Chamado)". No backend contracts or database schemas will be modified.

## Handoff Snapshot
- **Current Branch:** `feat/anonymous-ux-clarity`
- **Active Feature:** `anonymous-ux-clarity` (Concluída e verificada)
- **Completed:** T1 (AccessKeyNotice copy & heading) and T2 (RegistrationSuccess protocol clarification).
- **Validation:** `.specs/features/anonymous-ux-clarity/validation.md` VERDICT: PASS (664 testes web passando + typecheck limpo).
- **Next Step:** Aguardando revisão do usuário para merge na `main`.
