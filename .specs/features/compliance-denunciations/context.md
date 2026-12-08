# Compliance Denunciations Channel Context

**Gathered:** 2026-11-26
**Spec:** `.specs/features/compliance-denunciations/spec.md`
**Status:** Ready for design

---

## Feature Boundary

Enforce strict confidentiality for `TicketType.DENUNCIA` using a new `DENUNCIATION_VIEW` permission (bit 20), auto-route denunciations to `category.defaultSectorId` on submission, prevent assigning denunciations to unauthorized staff, and add a dedicated `/denunciar` whistleblowing intake form in `apps/web`.

---

## Implementation Decisions

### Confidentiality Permission Model
- Add `DENUNCIATION_VIEW` at bit `20` of `PERMISSION_BITS` (never renumbering bits 0–19).
- Seeded on `ADMIN` by default (plus SQL migration updating existing `ADMIN` roles); assignable to Compliance/Ouvidoria roles by administrators.
- Regular staff/managers with `TICKET_VIEW_ALL` cannot see `DENUNCIA` tickets unless they also hold `DENUNCIATION_VIEW`.

### Auto-Routing on Submission
- `DENUNCIA` tickets automatically route to `category.defaultSectorId` (if set and enabled) on creation (`status = 'ROUTED'`), appending `SUBMITTED` and `ROUTED` (`SYSTEM`) events.
- If no enabled `defaultSectorId` is configured, the denunciation stays `SUBMITTED` (`sectorId = null`), visible only to the consumer and `INSTALLATION`-scoped `DENUNCIATION_VIEW` holders.

### Agent's Discretion
- Exact Portuguese copy for the confidentiality notice on `/denunciar`.
- Optional query filter `?permission=DENUNCIATION_VIEW` on `GET /api/company/assignees` if helpful for the UI picker.

### Declined / Undiscussed Gray Areas → Assumptions
- None — all gray areas were resolved directly with the user.

---

## Specific References

- Permission bits contract: `apps/api/src/modules/permissions/permissions.ts`, `packages/contracts/src/enums.ts`
- Single source of truth for ticket access: `apps/api/src/modules/tickets/access.ts`
- Ticket submission & actions: `apps/api/src/modules/tickets/routes.ts`, `actions.ts`

---

## Deferred Ideas

- Creating/deleting custom roles (e.g., dedicated "Ouvidoria" role creation UI) — separate admin backlog item.
