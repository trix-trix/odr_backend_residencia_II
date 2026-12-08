# Anonymous Tracking and Account Upgrade Tasks

## Execution Protocol (MANDATORY -- do not skip)

Implement these tasks with the `tlc-spec-driven` skill: **activate it by name and follow its Execute flow and Critical Rules.** Do not search for skill files by filesystem path. The skill is the source of truth for the full flow (per-task cycle, sub-agent delegation, adequacy review, Verifier, discrimination sensor).

**If the skill cannot be activated, STOP and tell the user - do not proceed without it.**

---

**Design**: `.specs/features/anonymous-tracking/design.md`
**Status**: Approved

---

## Test Coverage Matrix

> Generated from codebase, project guidelines, and spec - confirm before Execute. Guidelines found: `AGENTS.md`, `apps/api/test/auth.integration.test.ts`, `apps/api/test/auth-rate-limit.integration.test.ts`, `apps/web/src/features/auth/`.

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| Shared Contracts (`@residencia/contracts`) | unit | Schema validation for `TrackTicketRequest`, `TrackTicketResponse`, and `UpgradeAnonymousRequest` | `apps/api/test/contracts/*.test.ts` | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- contracts` |
| Tracking Lookup & Upgrade API Routes | integration | Happy paths, anti-enumeration indistinguishable `401`, IP rate limiting (`429`), CSRF (`403`), duplicate email (`409`), old key revocation (`401`), and cross-tenant isolation | `apps/api/test/anonymous-tracking.integration.test.ts` | `pnpm --filter @residencia/api test -- anonymous-tracking.integration.test.ts` |
| Web `/acompanhar` & Upgrade UI | unit | Field labels per `AD-001`, form validation, API submission, navigation, error display, and session cache invalidation | `apps/web/src/features/tickets/components/track-ticket-page.test.tsx`, `apps/web/src/features/auth/components/upgrade-account-form.test.tsx` | `pnpm --filter @residencia/web test` |

## Gate Check Commands

> Generated from codebase - confirm before Execute.

| Gate Level | When to Use | Command |
| --- | --- | --- |
| Quick | After contract or web unit changes | `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/web test` |
| Full | After API integration tasks | `pnpm --filter @residencia/api test` |
| Build | After final task | `pnpm typecheck && pnpm lint && pnpm build && pnpm test` |

---

## Execution Plan

Phases are ordered and run sequentially - each phase completes before the next begins, and tasks within a phase execute in order.

### Phase 1: Contracts and Backend Endpoints

Shared Zod schemas, secure tracking lookup, and anonymous account upgrade with co-located integration tests.

```
T1 → T2 → T3
```

### Phase 2: Web UI and Full Verification

Public `/acompanhar` page, anonymous upgrade form, and full monorepo build gate.

```
T4 → T5 → T6
```

---

## Task Breakdown

### T1: Add TrackTicketRequest, TrackTicketResponse, and UpgradeAnonymousRequest contracts

**What**: Define and export `TrackTicketRequest`, `TrackTicketResponse` in `packages/contracts/src/tickets.ts` and `UpgradeAnonymousRequest` in `packages/contracts/src/auth.ts`, with contract unit tests.
**Where**: `packages/contracts/src/tickets.ts`
**Depends on**: None
**Reuses**: `RegisterRequest`, `AccountResponse`, `TicketResponse`
**Requirement**: ANON-01

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] Schemas exported from `@residencia/contracts`
- [ ] Unit tests validate bounds and trim behavior
- [ ] Quick gate passes: `pnpm --filter @residencia/contracts build && pnpm --filter @residencia/api test -- contracts`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(contracts): add anonymous tracking and account upgrade schemas`

---

### T2: Implement POST /api/tickets/track with anti-enumeration and rate-limit tests

**What**: Add public IP-rate-limited `POST /api/tickets/track` in `apps/api/src/modules/tickets/routes.ts` validating `accessKey` via `loginWithKey`, checking ticket ownership by `trackingCode`, rotating session via `signIn`, and returning uniform `401` on any mismatch, with co-located integration tests.
**Where**: `apps/api/src/modules/tickets/routes.ts`
**Depends on**: T1
**Reuses**: `loginWithKey`, `queryTickets`, `signIn`, `rateLimit`
**Requirement**: ANON-02

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Valid `{ trackingCode, accessKey }` establishes session and returns `200` with `{ account, ticket }`
- [ ] Wrong key, wrong tracking code, another consumer's tracking code, and cross-company lookup all return identical `401`
- [ ] IP rate limit returns `429` and missing CSRF returns `403`
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- anonymous-tracking.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(tickets): add secure tracking-code and access-key lookup endpoint`

---

### T3: Implement POST /api/auth/upgrade revoking old accessKey with integration tests

**What**: Add `upgradeAnonymousConsumer` in `apps/api/src/modules/auth/accounts.ts` and `POST /api/auth/upgrade` in `apps/api/src/modules/auth/routes.ts` to attach `name`, normalized `email`, and Argon2id `passwordHash` while clearing `keySelector` and `keyVerifierHash`, rotating session, and verifying full ticket continuity and old key revocation in `anonymous-tracking.integration.test.ts`.
**Where**: `apps/api/src/modules/auth/accounts.ts`
**Depends on**: T2
**Reuses**: `hashPassword`, `normalizeEmail`, `signIn`, `isUniqueViolation`
**Requirement**: ANON-03

**Tools**:

- MCP: NONE
- Skill: `test-driven-development`

**Done when**:

- [ ] Upgrade preserves all tickets/messages and revokes old `accessKey` (`401` on reuse)
- [ ] Duplicate email (`409`), already-identified consumer (`409`), and employee caller (`403`) handled cleanly
- [ ] Full gate passes: `pnpm --filter @residencia/api test -- anonymous-tracking.integration.test.ts`

**Tests**: integration
**Gate**: full

**Commit**: `feat(auth): add anonymous-to-identified consumer account upgrade endpoint`

---

### T4: Build public /acompanhar tracking page in apps/web with unit tests

**What**: Create `trackTicket` API client and public `/acompanhar` page using `AD-001` labels ("Código de Acompanhamento (Protocolo)" and "Chave Secreta de Acesso") and lost-key notice, redirecting to `/chamados/:id` on success, with unit tests.
**Where**: `apps/web/src/features/tickets/components/track-ticket-page.tsx`
**Depends on**: T3
**Reuses**: `apps/web/src/lib/api/client.ts`, `apps/web/src/features/auth/`
**Requirement**: ANON-04

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] `/acompanhar` route renders accessible form with `AD-001` labels and no-recovery warning
- [ ] Successful submit updates session cache and navigates to `/chamados/:id`
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add public anonymous ticket tracking page`

---

### T5: Build anonymous account upgrade form in apps/web with unit tests

**What**: Add `upgradeAnonymousAccount` client call and `UpgradeAccountForm` shown only to authenticated anonymous consumers (`account.anonymous === true`), refreshing session state on success, with unit tests.
**Where**: `apps/web/src/features/auth/components/upgrade-account-form.tsx`
**Depends on**: T4
**Reuses**: `apps/web/src/features/auth/api.ts`, shadcn form components
**Requirement**: ANON-05

**Tools**:

- MCP: NONE
- Skill: `frontend-ui-engineering`

**Done when**:

- [ ] Form validates `name`, `email`, and `password` (>= 12 chars) and warns that the old access key will be revoked
- [ ] On success, session query invalidates and `anonymous` becomes `false`
- [ ] Quick gate passes: `pnpm --filter @residencia/web test`

**Tests**: unit
**Gate**: quick

**Commit**: `feat(web): add anonymous-to-identified account upgrade form`

---

### T6: Record AD-005 and run full monorepo verification gate

**What**: Record `AD-005` (anonymous tracking lookup pairing `trackingCode` + `accessKey` and irrevocable `accessKey` revocation on upgrade) in `.specs/STATE.md` and run the full monorepo build gate.
**Where**: `.specs/STATE.md`
**Depends on**: T5
**Reuses**: Existing `.specs/STATE.md` format
**Requirement**: ANON-02, ANON-03

**Tools**:

- MCP: NONE
- Skill: NONE

**Done when**:

- [ ] `AD-005` recorded in `.specs/STATE.md`
- [ ] Build gate passes: `pnpm typecheck && pnpm lint && pnpm build && pnpm test`

**Tests**: integration
**Gate**: build

**Commit**: `docs(specs): record AD-005 for anonymous tracking and account upgrade`

---

## Phase Execution Map

```
Phase 1 → Phase 2

T1 → T2 → T3 → T4 → T5 → T6
```

---

## Task Granularity Check

| Task | Scope | Status |
| --- | --- | --- |
| T1: Shared contracts | `tickets.ts` + `auth.ts` + contract tests | ✅ Granular |
| T2: `POST /api/tickets/track` + tests | 1 route + integration tests | ✅ Granular |
| T3: `POST /api/auth/upgrade` + tests | 1 route/function + integration tests | ✅ Granular |
| T4: `/acompanhar` page + tests | 1 page component + unit tests | ✅ Granular |
| T5: Upgrade form + tests | 1 form component + unit tests | ✅ Granular |
| T6: AD-005 & full build gate | `.specs/STATE.md` + full gate | ✅ Granular |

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

---

## Test Co-location Validation

| Task | Code Layer Created/Modified | Matrix Requires | Task Says | Status |
| --- | --- | --- | --- | --- |
| T1 | Shared Contracts | unit | unit | ✅ OK |
| T2 | Tracking Lookup API Route | integration | integration | ✅ OK |
| T3 | Account Upgrade API Route | integration | integration | ✅ OK |
| T4 | Web `/acompanhar` Page | unit | unit | ✅ OK |
| T5 | Web Upgrade Form | unit | unit | ✅ OK |
| T6 | Docs / Full Monorepo Gate | integration | integration | ✅ OK |
