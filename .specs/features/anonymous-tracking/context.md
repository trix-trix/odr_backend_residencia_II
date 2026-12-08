# Anonymous Tracking and Account Upgrade Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/anonymous-tracking/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Deliver secure anonymous ticket lookup (`POST /api/tickets/track` + `/acompanhar` web page) requiring both `trackingCode` and `accessKey`, plus in-place upgrade of an anonymous consumer account to an identified email/password account (`POST /api/auth/upgrade` + web UI) while preserving all existing tickets and revoking the old `accessKey`. No database migrations are needed.

---

## Implementation Decisions

### Access Key Lifecycle on Upgrade
- Upgrading an anonymous consumer to email + password immediately revokes the old `accessKey` (`keySelector = null`, `keyVerifierHash = null`) in the same atomic transaction.
- Future logins use email + password (`POST /api/auth/login`); old `accessKey` returns `401`.

### No Access Key Rotation or Recovery
- Anonymous consumers are responsible for storing their single-issue `accessKey`. If lost, they must open a new ticket. No key rotation or recovery endpoint will be added.

### Security & Anti-Enumeration
- Lookup uses `POST /api/tickets/track` with body `{ trackingCode, accessKey }` (never `GET`), protected by CSRF and IP-keyed rate limiting.
- Invalid key, unknown tracking code, or tracking code belonging to another consumer all return one indistinguishable `401`.

### Agent's Discretion
- Placement of the "Identificar minha conta" form inside the existing consumer account/ticket layout in `apps/web`.
- Exact helper extraction between `modules/auth/accounts.ts` and `modules/tickets/routes.ts`.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- `AD-001` in `.specs/STATE.md` (UX Clarity for Anonymous Flow Codes)
- Existing auth routes & key verification: `apps/api/src/modules/auth/routes.ts`, `accounts.ts`, `access-key.ts`
- Existing `consumer` CHECK constraints: `apps/api/src/db/schema.ts:134-170`

---

## Deferred Ideas

- Password recovery / email verification for upgraded/identified consumers (Feature 7 `prod-auth-recovery`).
