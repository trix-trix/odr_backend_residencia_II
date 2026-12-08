# Compliance Denunciations Channel Design

**Spec**: `.specs/features/compliance-denunciations/spec.md`
**Status**: Approved

---

## Architecture Overview

Because every ticket read path (detail, events, conversations, attachments, mediations) already funnels through `canReadTicket` and every list funnels through `readableTicketsCondition` in `apps/api/src/modules/tickets/access.ts`, enforcing `DENUNCIATION_VIEW` there immediately secures the entire API surface. We add `DENUNCIATION_VIEW` at bit 20, backfill existing `ADMIN` roles via SQL migration, guard `assign` against unauthorized assignees, add auto-routing on `DENUNCIA` creation in `POST /api/tickets`, and build `/denunciar` in `apps/web`.

```mermaid
flowchart TD
    Web["apps/web /denunciar"] -->|POST /api/tickets type=DENUNCIA| Submit["modules/tickets/routes.ts (auto-route to defaultSectorId)"]
    Access["modules/tickets/access.ts (canReadTicket + readableTicketsCondition)"] --> Check["If type=DENUNCIA -> require DENUNCIATION_VIEW"]
    Perm["PERMISSION_BITS.DENUNCIATION_VIEW = 20"] --> Access
    Perm --> Assign["modules/tickets/actions.ts (assign guard)"]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `Permission` enum & `PERMISSION_BITS` | `packages/contracts/src/enums.ts`, `apps/api/src/modules/permissions/permissions.ts` | Append `DENUNCIATION_VIEW` at bit `20`; `SEEDED_ROLES.ADMIN` already uses `ALL_PERMISSIONS` |
| `canReadTicket` & `readableTicketsCondition` | `apps/api/src/modules/tickets/access.ts` | Extend `canReadTicket` signature to include `type` (`Pick<Ticket, 'type' | 'consumerId' | 'assigneeId' | 'sectorId'>`) and mirror the `DENUNCIA` guard in SQL |
| `ticket-access.integration.test.ts` | `apps/api/test/ticket-access.integration.test.ts` | Extend existing parity matrix test to cover both `RECLAMACAO` and `DENUNCIA` |
| `POST /api/tickets` | `apps/api/src/modules/tickets/routes.ts` | Inspect `selected.defaultSectorId` when `input.type === 'DENUNCIA'` |

### Integration Points

| System | Integration Method |
| --- | --- |
| `packages/contracts/src/enums.ts` | Add `'DENUNCIATION_VIEW'` to `Permission` enum |
| `apps/api/drizzle/` | Custom SQL migration adding bit 20 (`1048576`) to existing `role` rows with `code = 'ADMIN'` |
| `apps/api/src/modules/tickets/access.ts` | Gate `TICKET_VIEW_ALL` branch on `can(account, 'DENUNCIATION_VIEW')` when `ticket.type === 'DENUNCIA'` |
| `apps/api/src/modules/tickets/actions.ts` | Verify target assignee's role mask includes `DENUNCIATION_VIEW` when assigning a `DENUNCIA` |
| `apps/web/src/routes/` | Add `/denunciar` route and update permission labels in `apps/web/src/lib/labels.ts` |

---

## Components

### Permission Bit & Migration
- **Purpose**: Persist `DENUNCIATION_VIEW` at bit 20 and backfill existing `ADMIN` roles.
- **Location**: `packages/contracts/src/enums.ts`, `apps/api/src/modules/permissions/permissions.ts`, `apps/api/drizzle/`
- **Dependencies**: None.
- **Reuses**: `toMask`, `ALL_PERMISSIONS`.

### Confidential Ticket Access (`access.ts`)
- **Purpose**: Enforce `DENUNCIATION_VIEW` on `DENUNCIA` reads in both JS predicate and SQL filter.
- **Location**: `apps/api/src/modules/tickets/access.ts`
- **Interfaces**:
  - `canReadTicket(account, ticket: Pick<Ticket, 'type' | 'consumerId' | 'assigneeId' | 'sectorId'>): boolean`
  - `readableTicketsCondition(account): SQL` (when staff has `TICKET_VIEW_ALL` without `DENUNCIATION_VIEW`, restrict the `TICKET_VIEW_ALL` branch to `eq(ticketTable.type, 'RECLAMACAO')`)
- **Dependencies**: `drizzle-orm`, `can`.
- **Reuses**: Existing scope switch (`INSTALLATION`, `SECTOR`, `FILIAL`, `SELF`).

### Auto-Routing & Assignment Guard (`routes.ts`, `actions.ts`)
- **Purpose**: Route new `DENUNCIA` tickets to `category.defaultSectorId` (if enabled) and block assigning `DENUNCIA` to staff without `DENUNCIATION_VIEW`.
- **Location**: `apps/api/src/modules/tickets/routes.ts`, `apps/api/src/modules/tickets/actions.ts`
- **Dependencies**: `sector`, `role`, `employee` tables.
- **Reuses**: Existing `withCompany` transactions.

### Web Whistleblowing Form (`/denunciar`)
- **Purpose**: Dedicated compliance intake screen with confidentiality notice and anonymous option.
- **Location**: `apps/web/src/features/tickets/components/denunciation-form.tsx`
- **Dependencies**: `@residencia/contracts`, `apps/web/src/features/tickets/api.ts`.
- **Reuses**: Existing ticket submission mutation and `AD-001` confirmation screen.

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Staff without `DENUNCIATION_VIEW` accesses a `DENUNCIA` by ID | `404 Not Found` via `canReadTicket` | Never leaks existence of confidential reports |
| Manager attempts to assign a `DENUNCIA` to staff without `DENUNCIATION_VIEW` | `400 Bad Request` ("Employee is not authorized for denunciations") | Prevents accidental confidentiality breach |
| `category.defaultSectorId` points to a disabled sector | Ignore auto-routing; leave `sectorId = null`, `status = 'SUBMITTED'` | Submission never fails due to disabled default sector |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| `apps/web/src/lib/labels.ts` maps every `Permission` exhaustively via `Record<Permission, string>` | `apps/web/src/lib/labels.ts` | Adding `DENUNCIATION_VIEW` to `Permission` breaks web `typecheck` until label is added | Add Portuguese label (`Visualizar denúncias (Compliance)`) in the same task or immediately in the web task |
| `permissions.test.ts` pins every bit position | `apps/api/test/modules/permissions/permissions.test.ts` | Adding bit 20 requires updating the pinned bit test explicitly | Update `permissions.test.ts` in T1 to pin `DENUNCIATION_VIEW: 20` |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| SQL filtering in `readableTicketsCondition` | `and(scopeCondition, eq(ticketTable.type, 'RECLAMACAO'))` when `!can(account, 'DENUNCIATION_VIEW')` | Preserves `assigneeId` branch while keeping list pagination counts 100% accurate in PostgreSQL |
