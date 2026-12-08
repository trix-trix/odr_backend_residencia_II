# Anonymous Tracking and Account Upgrade Design

**Spec**: `.specs/features/anonymous-tracking/spec.md`
**Status**: Approved

---

## Architecture Overview

This feature requires zero database schema changes because `consumer` already supports transitioning from key-only to email/password-only credentials under its existing `CHECK` constraints (`consumer_password_credential_complete`, `consumer_key_credential_complete`, `consumer_has_a_credential`). We add two contracts (`TrackTicketRequest`/`TrackTicketResponse` and `UpgradeAnonymousRequest`), two API endpoints (`POST /api/tickets/track` and `POST /api/auth/upgrade`), and two web flows (`/acompanhar` public tracking page and the anonymous-to-identified upgrade form).

```mermaid
flowchart TD
    WebTrack["apps/web /acompanhar"] -->|POST /api/tickets/track| TrackRoute["modules/tickets/routes.ts"]
    TrackRoute --> KeyAuth["Reuse: modules/auth/accounts.ts (loginWithKey)"]
    TrackRoute --> TicketQuery["Reuse: queryTickets + signIn"]
    WebUpgrade["apps/web Upgrade Form"] -->|POST /api/auth/upgrade| AuthRoute["modules/auth/routes.ts"]
    AuthRoute --> UpgradeFn["modules/auth/accounts.ts (upgradeAnonymousConsumer)"]
    UpgradeFn --> DB["PostgreSQL consumer (atomic UPDATE + version)"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `loginWithKey` | `apps/api/src/modules/auth/accounts.ts` | Reuse exact selector + SHA-256 constant-time verifier check for `POST /api/tickets/track` |
| `hashPassword` & email normalization | `apps/api/src/modules/auth/accounts.ts` | Reuse Argon2id hashing and `normalizeEmail` for `upgradeAnonymousConsumer` |
| `rateLimit(..., { keyBy: 'ip' })` | `apps/api/src/plugins/rate-limit.ts` | Protect `POST /api/tickets/track` against brute force |
| `queryTickets` & `response` | `apps/api/src/modules/tickets/routes.ts` | Serialize the matched ticket in `TrackTicketResponse` |
| `signIn` & `toAccountResponse` | `apps/api/src/plugins/session.ts`, `modules/auth/account.ts` | Establish/rotate Redis session after tracking lookup and after upgrade |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/tickets.ts` & `auth.ts` | Add `TrackTicketRequest`, `TrackTicketResponse`, and `UpgradeAnonymousRequest` |
| `apps/api/src/modules/tickets/routes.ts` | Add public IP-rate-limited `POST /api/tickets/track` |
| `apps/api/src/modules/auth/routes.ts` & `accounts.ts` | Add `upgradeAnonymousConsumer` and `POST /api/auth/upgrade` |
| `apps/web/src/routes/` & `apps/web/src/features/auth/` | Add `/acompanhar` route and `UpgradeAccountForm` component |

---

## Components

### Contracts (`packages/contracts`)
- **Purpose**: Share strict Zod request/response schemas between API and Web.
- **Location**: `packages/contracts/src/tickets.ts`, `packages/contracts/src/auth.ts`
- **Interfaces**:
  - `TrackTicketRequest = z.object({ trackingCode: z.string().trim().min(1).max(32), accessKey: z.string().trim().min(1).max(128) })`
  - `TrackTicketResponse = z.object({ account: AccountResponse, ticket: TicketResponse })`
  - `UpgradeAnonymousRequest = RegisterRequest` (same `name`, `email`, `password` bounds)
- **Dependencies**: `zod`.
- **Reuses**: `RegisterRequest`, `AccountResponse`, `TicketResponse`.

### Secure Tracking Lookup (`POST /api/tickets/track`)
- **Purpose**: Authenticate an anonymous consumer by `accessKey`, verify ownership of `trackingCode`, rotate session, and return ticket + account.
- **Location**: `apps/api/src/modules/tickets/routes.ts`
- **Dependencies**: `loginWithKey`, `queryTickets`, `signIn`, `rateLimit`.
- **Reuses**: Existing `auth-key` rate-limit config (`app.config.authRateLimits.key`).

### Anonymous Account Upgrade (`POST /api/auth/upgrade`)
- **Purpose**: Convert an authenticated anonymous `consumer` row to an identified email/password account and revoke its `accessKey`.
- **Location**: `apps/api/src/modules/auth/accounts.ts`, `apps/api/src/modules/auth/routes.ts`
- **Interfaces**: `upgradeAnonymousConsumer(tx, consumerId, input): Promise<Consumer>`
- **Dependencies**: Argon2id `hashPassword`, `isUniqueViolation`, `signIn`.
- **Reuses**: `registerConsumer` password/email logic.

### Web Tracking & Upgrade UI
- **Purpose**: Public `/acompanhar` page and in-app "Identificar minha conta" form for anonymous consumers.
- **Location**: `apps/web/src/features/tickets/components/track-ticket-page.tsx`, `apps/web/src/features/auth/components/upgrade-account-form.tsx`
- **Dependencies**: `@residencia/contracts`, TanStack Router & Query, shadcn form components.
- **Reuses**: Existing auth/ticket API clients and `AD-001` copy conventions.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Invalid key, unknown tracking code, disabled account, or another consumer's tracking code on `/api/tickets/track` | Single indistinguishable `401 Unauthorized` ("Invalid tracking code or access key") | Prevents enumeration of valid protocols |
| Excessive `/api/tickets/track` requests from same IP | `429 Too Many Requests` via `rateLimit` (`keyBy: 'ip'`) | Blocks brute-force guessing |
| Employee calls `/api/auth/upgrade` | `403 Forbidden` | Clear boundary |
| Already-identified consumer calls `/api/auth/upgrade` or version race | `409 Conflict` | Prevents double upgrade |
| Duplicate email on `/api/auth/upgrade` (`23505` on `consumer_email_unique`) | `409 Conflict` | Keeps anonymous account and `accessKey` intact |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| Timing or status-code differences between invalid key and wrong tracking code could leak protocol existence | `apps/api/src/modules/tickets/routes.ts` | Attacker could probe valid tracking codes | Catch `401` from `loginWithKey` and map both key failure and missing/unowned ticket to the exact same `401` message and status |
| `consumer` session cache on frontend could show stale `anonymous: true` after upgrade | `apps/web/src/features/auth/` | UI continues offering upgrade form after success | Invalidate session query cache immediately on `POST /api/auth/upgrade` success |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| No DB migration needed | Reuse existing `consumer` columns & CHECKs | `schema.ts` already enforces `(email, passwordHash)` and `(keySelector, keyVerifierHash)` symmetry and `consumer_has_a_credential` |
| `POST /api/tickets/track` establishes full consumer session | Call `signIn(request, account)` on success | Lets the consumer immediately read events, messages, attachments, and reply without a second login call |
