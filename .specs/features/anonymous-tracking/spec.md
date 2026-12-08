# Anonymous Tracking and Account Upgrade Specification

## Problem Statement

Anonymous consumers receive a secret `accessKey` at account creation and a public `trackingCode` upon ticket submission, but the platform lacks a dedicated public lookup flow pairing `trackingCode` + `accessKey` to jump directly to a specific case, as well as a way for an anonymous consumer to upgrade their account with name, email, and password while preserving case history. Without these flows, returning anonymous citizens face friction locating a specific case and cannot opt into identified account access.

## Goals

- [ ] Provide a rate-limited, credential-verified `POST /api/tickets/track` endpoint that validates `trackingCode` + `accessKey`, establishes the consumer session, and returns the exact ticket without leaking protocol existence.
- [ ] Provide a public `/acompanhar` page in `apps/web` following `AD-001` terminology ("Código de Acompanhamento (Protocolo)" and "Chave Secreta de Acesso") that signs the consumer in and navigates straight to the ticket detail view.
- [ ] Provide `POST /api/auth/upgrade` (and corresponding web UI) allowing an authenticated anonymous consumer to attach `name`, `email`, and `password`, revoking the old `accessKey` while preserving all tickets, messages, and attachments.

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
| --- | --- |
| Access key rotation or recovery | Confirmed product decision: anonymous consumers must safeguard their single-issue `accessKey`; if lost, they must open a new ticket |
| Lookup by `trackingCode` alone (without `accessKey`) | Explicitly forbidden by `AGENTS.md` and LGPD privacy rules; `trackingCode` is an identifier, never a credential |
| Linking an anonymous ticket to an already-existing identified account | Merging two distinct `consumer` rows introduces account-takeover and deduplication risks; upgrade converts the existing anonymous row in place |
| Email verification and password reset | Covered by Feature 7 (`prod-auth-recovery`) |

---

## Assumptions & Open Questions

Every ambiguity is resolved or recorded here - nothing is left silently unclear.

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Old `accessKey` after upgrade | Revoke immediately by setting `keySelector = null` and `keyVerifierHash = null` in the same `UPDATE` | Confirmed by user; satisfies `consumer_key_credential_complete` and `consumer_has_a_credential` CHECKs while shrinking attack surface | y |
| Access key rotation / recovery | Not implemented; lost key requires opening a new ticket | Confirmed by user; preserves zero-recovery security invariant in `AGENTS.md` | y |
| HTTP method for tracking lookup | `POST /api/tickets/track` (body `{ trackingCode, accessKey }`), never `GET` with query params | Prevents secret `accessKey` from leaking into browser history, proxy logs, or `Referer` headers | y |
| Error response on invalid key or mismatched tracking code | Uniform `401 Unauthorized` ("Invalid tracking code or access key") for malformed key, unknown key, unknown tracking code, disabled consumer, or tracking code belonging to another consumer | Prevents protocol enumeration and oracle attacks | y |
| Database schema changes | None required; existing `consumer` and `ticket` tables already satisfy all constraints | Verified directly in `apps/api/src/db/schema.ts:134-170` | y |

**Open questions:** none - all resolved or logged above.

---

## Implicit-Requirement Dimensions Sweep

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | `TrackTicketRequest` (`trackingCode` trimmed 1..32, `accessKey` trimmed 1..128) and `UpgradeAnonymousRequest` (`name` 1..120, normalized `email` <= 254, `password` 12..128) validated via `@residencia/contracts`. |
| Failure / partial-failure states | Upgrade executes inside `withCompany` in a single atomic `UPDATE` with `version` match; session rotation (`signIn`) runs only after DB commit succeeds. |
| Idempotency / retry / duplicate handling | Calling `POST /api/auth/upgrade` on an already-identified consumer returns `409 Conflict`; duplicate email within the company returns `409 Conflict`. |
| Auth boundaries & rate limits | `POST /api/tickets/track` is `access: 'public'` with IP-keyed rate limit (`keyBy: 'ip'`, `auth-key` bucket) + CSRF. `POST /api/auth/upgrade` requires authenticated anonymous `CONSUMER` session + CSRF (staff or identified consumers get `403`/`409`). |
| Concurrency / ordering | Optimistic locking (`WHERE id = ... AND version = <read>`) on `consumer` upgrade prevents concurrent double-upgrade races (`409`); unique `(company_id, email)` catches concurrent email collisions (`23505` -> `409`). |
| Data lifecycle / expiry | Revoked `keySelector`/`keyVerifierHash` are cleared permanently on upgrade; old key can never sign in again (`401`). |
| Observability | Never log `accessKey` or `password`; DB errors sanitized by existing `errors` plugin. |
| External-dependency failure | N/A because lookup and upgrade use only PostgreSQL (`withCompany`) and Redis sessions. |
| State-transition integrity | `consumer` transitions unidirectionally from `anonymous: true` (`email IS NULL`, `keyVerifierHash IS NOT NULL`) to `anonymous: false` (`email IS NOT NULL`, `passwordHash IS NOT NULL`, `keyVerifierHash IS NULL`). |

---

## User Stories

### P1: Secure Tracking-Code + Access-Key Lookup (API & Web) ⭐ MVP

**User Story**: As an anonymous consumer returning later, I want to enter my `trackingCode` and my secret `accessKey` on `/acompanhar` so that I can securely view my case's progress and reply without exposing my case to anyone who only knows the protocol number.

**Why P1**: Core anonymous follow-up journey required by the ODR user flows and LGPD privacy guarantees.

**Acceptance Criteria**:

1. WHEN a visitor sends `POST /api/tickets/track` with a valid `{ trackingCode, accessKey }` belonging to the same enabled consumer in the request company THEN the system SHALL establish a rotated session for that consumer (`signIn`) and return `200` with `{ account: AccountResponse, ticket: TicketResponse }`.
2. IF `POST /api/tickets/track` receives a malformed key, unknown key, wrong verifier, disabled consumer, unknown `trackingCode`, or a `trackingCode` belonging to a different consumer or company THEN the system SHALL return an indistinguishable `401 Unauthorized` without establishing a session.
3. The system SHALL enforce IP-based rate limiting (`keyBy: 'ip'`) on `POST /api/tickets/track` so repeated brute-force attempts receive `429 Too Many Requests`.
4. WHEN a visitor submits valid protocol and secret key on `/acompanhar` in `apps/web` THEN the frontend SHALL call `POST /api/tickets/track`, update auth/session cache, and navigate directly to the ticket detail page (`/chamados/:id`).
5. The `/acompanhar` UI SHALL label the fields per `AD-001` ("Código de Acompanhamento (Protocolo)" and "Chave Secreta de Acesso") and display a clear notice that a lost key cannot be recovered.

**Independent Test**: Submit an anonymous ticket, log out, call `POST /api/tickets/track` with `{ trackingCode, accessKey }` (and verify `401` with wrong key or another consumer's `trackingCode`), then verify `/acompanhar` renders and navigates to the ticket on submit.

---

### P1: Upgrade Anonymous Consumer to Identified Account ⭐ MVP

**User Story**: As an authenticated anonymous consumer, I want to add my name, email, and password to my account so that I can sign in with email/password going forward without losing my open tickets and messages.

**Why P1**: Lets citizens opt into identified access mid-case while keeping full case continuity.

**Acceptance Criteria**:

1. WHEN an authenticated anonymous consumer sends `POST /api/auth/upgrade` with valid `{ name, email, password }` THEN the system SHALL hash the password with Argon2id, normalize the email, update the existing `consumer` row (`name`, `email`, `passwordHash`, `keySelector = null`, `keyVerifierHash = null`, `version + 1`), rotate the session (`signIn`), and return `200` with `AccountResponse` (`anonymous: false`).
2. WHEN an upgraded consumer subsequently calls `GET /api/tickets` or `GET /api/tickets/:id` THEN the system SHALL return all tickets, events, messages, and attachments originally created while anonymous.
3. IF an upgraded consumer attempts to sign in with their old `accessKey` via `POST /api/auth/key` or `POST /api/tickets/track` THEN the system SHALL reject the request with `401 Unauthorized`.
4. WHEN an authenticated anonymous consumer uses the "Identificar minha conta" form in `apps/web` THEN the frontend SHALL call `POST /api/auth/upgrade`, refresh the session state, and confirm that future sign-ins use email and password.

**Independent Test**: Register anonymous consumer, submit a ticket, call `POST /api/auth/upgrade`, verify old `accessKey` returns `401`, log in with new email/password, and verify the original ticket is still listed and readable.

---

## Edge Cases

- IF `POST /api/auth/upgrade` is called by an employee THEN the system SHALL return `403 Forbidden`.
- IF `POST /api/auth/upgrade` is called by a consumer who is already identified (`anonymous: false`) THEN the system SHALL return `409 Conflict`.
- IF `POST /api/auth/upgrade` is called with an email already registered to another consumer in the same company THEN the system SHALL return `409 Conflict` without modifying the account or revoking the current `accessKey`.
- IF `POST /api/auth/upgrade` is called with a password shorter than `PASSWORD_MIN_LENGTH` (12) THEN the system SHALL return `400 Bad Request`.
- IF `POST /api/tickets/track` is called without a valid CSRF token THEN the system SHALL return `403 Forbidden`.
- WHEN `POST /api/tickets/track` is called with a lowercase or padded `trackingCode` matching a stored uppercase code THEN the system SHALL normalize whitespace/case consistently before lookup (or reject cleanly if invalid format).

---

## Requirement Traceability

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| ANON-01 | P1: Secure Tracking-Code + Access-Key Lookup (Contracts) | Design | Pending |
| ANON-02 | P1: Secure Tracking-Code + Access-Key Lookup (API `POST /api/tickets/track`) | Design | Pending |
| ANON-03 | P1: Upgrade Anonymous Consumer (API `POST /api/auth/upgrade`) | Design | Pending |
| ANON-04 | P1: Public `/acompanhar` Page in Web UI | Design | Pending |
| ANON-05 | P1: Anonymous Account Upgrade Form in Web UI | Design | Pending |

**Coverage:** 5 total, 5 mapped to design/tasks, 0 unmapped.

---

## Success Criteria

- [ ] Anonymous consumer can log out, return to `/acompanhar`, enter `trackingCode` + `accessKey`, and view/reply to their ticket.
- [ ] Trying `trackingCode` with a wrong key or another consumer's key returns an indistinguishable `401` and hits IP rate limiting on abuse.
- [ ] Anonymous consumer can upgrade to email/password, preserving all tickets while permanently invalidating the old `accessKey`.
- [ ] Full monorepo gate (`pnpm typecheck && pnpm lint && pnpm build && pnpm test`) passes with zero regressions.
