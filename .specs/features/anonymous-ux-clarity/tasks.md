# Anonymous UX Clarity Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Spec**: `.specs/features/anonymous-ux-clarity/spec.md`
**Status**: Draft

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `apps/web/AGENTS.md`, `vitest.config.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Component (UI Presentation) | unit | 1:1 to spec ACs; check copy, visual alerts and interaction | `apps/web/src/**/__test__/*.test.tsx`, `apps/web/src/**/*.test.tsx` | `corepack pnpm --filter @residencia/web test --run` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After tasks with unit tests only | `corepack pnpm --filter @residencia/web test --run` |
| Full | After integration/route tasks | `corepack pnpm --filter @residencia/web test --run` |
| Build | After phase completion | `corepack pnpm typecheck && corepack pnpm --filter @residencia/web test --run` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Clarify Presentation

```
T1 → T2
```

---

## Task Breakdown

### T1: Clarify AccessKey Presentation in AccessKeyNotice

**What**: Update copy and visual styling in `AccessKeyNotice` to clearly brand the access key as a private secret credential / return password.
**Where**: `apps/web/src/features/auth/components/access-key-notice.tsx`
**Depends on**: None
**Reuses**: `apps/web/src/features/auth/components/access-key-notice.tsx`
**Requirement**: AUTH-01, AUTH-02

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [x] Heading explicitly states "Chave Secreta de Acesso (Sua Senha de Retorno)"
- [x] Explanatory text describes that this key is an account password for returning and cannot be recovered
- [x] Unit tests in `apps/web/src/features/auth/components/access-key-notice.test.tsx` assert the new copy and pass
- [x] Gate check passes: `corepack pnpm --filter @residencia/web test --run`

**Tests**: unit
**Gate**: quick

---

### T2: Clarify TrackingCode Presentation in RegistrationSuccess

**What**: Update copy and contextual guidance in `RegistrationSuccess` to label the tracking code as a ticket protocol and explain its distinction from the access key.
**Where**: `apps/web/src/features/tickets/registration/registration-success.tsx`
**Depends on**: T1
**Reuses**: `apps/web/src/features/tickets/registration/registration-success.tsx`
**Requirement**: TKT-01, TKT-02

**Tools**:
- MCP: `filesystem`
- Skill: NONE

**Done when**:
- [ ] Tracking code label is updated to "Código de Acompanhamento (Protocolo do Chamado)"
- [ ] Contextual text explains the difference between this protocol and the access key required to log back in
- [ ] Unit tests in `apps/web/src/features/tickets/registration/registration-success.test.tsx` (or registration tests) pass
- [ ] Gate check passes: `corepack pnpm --filter @residencia/web test --run`

**Tests**: unit
**Gate**: quick

---

## Phase Execution Map

```
Phase 1:  T1 ------→ T2
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Clarify AccessKey Presentation in AccessKeyNotice | 1 component + test | ✅ Granular |
| T2: Clarify TrackingCode Presentation in RegistrationSuccess | 1 component + test | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| --- | --- | --- | --- |
| T1 | None | None | ✅ Match |
| T2 | T1 | T1 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1: Clarify AccessKey Presentation in AccessKeyNotice | Component (UI Presentation) | unit | unit | ✅ OK |
| T2: Clarify TrackingCode Presentation in RegistrationSuccess | Component (UI Presentation) | unit | unit | ✅ OK |
