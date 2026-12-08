# Compliance Denunciations Channel Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/compliance-denunciations/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `apps/api/test/modules/permissions/permissions.test.ts`, `apps/api/test/ticket-access.integration.test.ts`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Permissions Bitmask & Migration | unit + integration | Pinned bit 20 test + existing `ADMIN` role backfill verified | `apps/api/test/modules/permissions/permissions.test.ts`, `apps/api/test/persistence.integration.test.ts` | `pnpm --filter @residencia/api test -- permissions.test.ts persistence.integration.test.ts` |
| Ticket Access, Submission & Assign | integration | Full parity between `canReadTicket` and `readableTicketsCondition` for `DENUNCIA` vs `RECLAMACAO`, auto-routing, and assign guard | `apps/api/test/ticket-access.integration.test.ts`, `apps/api/test/ticket-submission.integration.test.ts`, `apps/api/test/ticket-actions.integration.test.ts` | `pnpm --filter @residencia/api test -- ticket-access.integration.test.ts ticket-submission.integration.test.ts ticket-actions.integration.test.ts` |
| Web `/denunciar` & Permission Labels | unit | Exhaustive label typing, form submission with `type: 'DENUNCIA'`, confidentiality notice | `apps/web/src/features/tickets/components/denunciation-form.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After permission/label/web unit changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- permissions.test.ts && pnpm --filter @residencia/web test` |
| Full | After API integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Permission Bit & Confidential Access Enforcement

Add `DENUNCIATION_VIEW` (bit 20), backfill existing `ADMIN` roles, and enforce confidentiality across access, auto-routing, and assignment.

```
T1 → T2 → T3
```

### Phase 2: Web Whistleblowing Intake & Full Verification

Add `/denunciar` UI, record `AD-006`, and run full monorepo build gate.

```
T4 → T5
```

---

## Task Breakdown

### T1: Add DENUNCIATION_VIEW permission (bit 20), web label, and ADMIN backfill migration

**What**: Add `DENUNCIATION_VIEW` to `Permission` in `packages/contracts/src/enums.ts`, map it to bit `20` in `apps/api/src/modules/permissions/permissions.ts`, add Portuguese label in `apps/web/src/lib/labels.ts`, create custom SQL migration backfilling bit 20 on existing `ADMIN` roles, and update `permissions.test.ts`.
**Where**: `apps/api/src/modules/permissions/permissions.ts`
**Depends on**: None
**Reuses**: `PERMISSION_BITS`, `ALL_PERMISSIONS`
**Requirement**: COMP-01

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `DENUNCIATION_VIEW` pinned at bit 20 in `permissions.test.ts` without changing bits 0–19
- [ ] Custom migration backfills `permission_mask = permission_mask | 1048576` for `code = 'ADMIN'`
- [ ] Quick gate passes: `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- permissions.test.ts && pnpm --filter @residencia/web typecheck`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(permissions): add DENUNCIATION_VIEW permission bit and admin backfill`

---

### T2: Enforce DENUNCIATION_VIEW in canReadTicket, readableTicketsCondition, and assign guard

**What**: Update `canReadTicket` and `readableTicketsCondition` in `apps/api/src/modules/tickets/access.ts` so staff without `DENUNCIATION_VIEW` cannot list or read `DENUNCIA` tickets, guard `POST /api/tickets/:id/assign` against unauthorized assignees (`400`), and expand `ticket-access.integration.test.ts` and `ticket-actions.integration.test.ts`.
**Where**: `apps/api/src/modules/tickets/access.ts`
**Depends on**: T1
**Reuses**: `canReadTicket`, `readableTicketsCondition`, `ticket-access.integration.test.ts`
**Requirement**: COMP-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Staff with `TICKET_VIEW_ALL` but without `DENUNCIATION_VIEW` get `404` on `DENUNCIA` and zero `DENUNCIA` rows in list/count
- [ ] Parity test verifies `canReadTicket` and `readableTicketsCondition` agree across `RECLAMACAO` and `DENUNCIA`
- [ ] Assigning a `DENUNCIA` to staff without `DENUNCIATION_VIEW` returns `400`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- ticket-access.integration.test.ts ticket-actions.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(tickets): enforce DENUNCIATION_VIEW confidentiality on access and assignment`

---

### T3: Auto-route DENUNCIA submissions to category.defaultSectorId with integration tests

**What**: Update `POST /api/tickets` in `apps/api/src/modules/tickets/routes.ts` so `type === 'DENUNCIA'` auto-routes to `category.defaultSectorId` (when enabled) with `status: 'ROUTED'` and a `SYSTEM` `ROUTED` event, and add integration tests in `ticket-submission.integration.test.ts`.
**Where**: `apps/api/src/modules/tickets/routes.ts`
**Depends on**: T2
**Reuses**: `ticket-submission.integration.test.ts`
**Requirement**: COMP-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] `DENUNCIA` with enabled `defaultSectorId` creates `ROUTED` ticket + `SUBMITTED` and `ROUTED` events
- [ ] `DENUNCIA` with null/disabled `defaultSectorId` stays `SUBMITTED` (`sectorId: null`)
- [ ] `RECLAMACAO` behavior remains unchanged
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- ticket-submission.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(tickets): auto-route denunciation submissions to default compliance sector`

---

### T4: Build dedicated /denunciar whistleblowing intake page in apps/web with unit tests

**What**: Create `DenunciationForm` and `/denunciar` route in `apps/web` tailored for compliance reporting (no consumer-order fields, explicit confidentiality notice, anonymous option), submitting `type: 'DENUNCIA'`, with unit tests.
**Where**: `apps/web/src/features/tickets/components/denunciation-form.tsx`
**Depends on**: T3
**Reuses**: Existing ticket submission client and `AD-001` confirmation UI
**Requirement**: COMP-04

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] `/denunciar` renders confidentiality notice, anonymous option, and submits `type: 'DENUNCIA'`
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add dedicated compliance denunciation intake page`

---

### T5: Record AD-006 and run full monorepo verification gate

**What**: Record `AD-006` (`DENUNCIATION_VIEW` bit 20 confidentiality boundary and auto-routing for `DENUNCIA`) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T4
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: COMP-01, COMP-02

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-006` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-006 for compliance denunciations channel`

---

## Phase Execution Map

```
Phase 1 → Phase 2

T1 → T2 → T3 → T4 → T5
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Permission bit 20 + label + migration | Permission definition + backfill | ✅ Granular |
| T2: Access & assign confidentiality + tests | `access.ts` + `actions.ts` guard + tests | ✅ Granular |
| T3: Auto-routing on submit + tests | `routes.ts` submit + tests | ✅ Granular |
| T4: Web `/denunciar` form + tests | 1 page/form + unit tests | ✅ Granular |
| T5: AD-006 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

---

## Diagram-Definition Cross-Check

| Task | Depends On (task body) | Diagram Shows | Status |
| --- | --- | --- | --- |
| T1 | None | Start of Phase 1 | ✅ Match |
| T2 | T1 | T1 → T2 | ✅ Match |
| T3 | T2 | T2 → T3 | ✅ Match |
| T4 | T3 | T3 → T4 | ✅ Match |
| T5 | T4 | T4 → T5 | ✅ Match |

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Permissions Bitmask & Migration | unit | unit | ✅ OK |
| T2 | Ticket Access & Assign | integration | integration | ✅ OK |
| T3 | Ticket Submission | integration | integration | ✅ OK |
| T4 | Web `/denunciar` Form | unit | unit | ✅ OK |
| T5 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
