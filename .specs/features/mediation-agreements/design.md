# Mediation and Agreements Design

**Spec**: `.specs/features/mediation-agreements/spec.md`
**Status**: Approved

---

## Architecture Overview

We introduce a dedicated `apps/api/src/modules/mediation/` feature module backed by three new company-owned PostgreSQL tables (`mediation`, `agreement`, `agreement_acceptance`) protected by composite `(company_id, id)` foreign keys and `company_isolation` RLS. All writes execute inside `withCompany(app.db, companyId, tx)` transactions with optimistic locking (`version`), updating `ticket`, `conversation`, `ticket_event`, and `notification` atomically.

```mermaid
flowchart TD
    Web["apps/web (MediationPanel / AgreementPanel)"] --> API["Fastify Routes: modules/mediation/routes.ts"]
    API --> Service["Domain Logic: modules/mediation/service.ts"]
    Service --> Access["Reuse: modules/tickets/access.ts (canReadTicket / readableTicketsCondition)"]
    Service --> DB["PostgreSQL (withCompany + RLS)"]
    DB --> T1["mediation"]
    DB --> T2["agreement + agreement_acceptance"]
    DB --> T3["ticket + ticket_event + conversation + notification"]
    Conv["modules/conversations/routes.ts"] --> DB
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| Mediation & Agreement Zod contracts | `packages/contracts/src/mediation.ts` | Import directly as Fastify route schemas (request/response/query) |
| Ticket scope & readability | `apps/api/src/modules/tickets/access.ts` | Reuse `canReadTicket` for single-item checks (returning `404` on denial) and `readableTicketsCondition` for `GET /api/mediations` |
| Optimistic locking & transaction wrapper | `apps/api/src/db/index.ts` | Use `withCompany(app.db, companyId, tx)` and `UPDATE ... WHERE id = ... AND version = ...` |
| Conversation messaging | `apps/api/src/modules/conversations/routes.ts` | Reuse `GET/POST /api/conversations/:id/messages`; adjust staff write check slightly to also allow `MEDIATION_CONDUCT` on `MEDIATION` conversations |
| RLS migration pattern | `apps/api/drizzle/0006_notification_rls.sql` | Copy `GRANT ... TO residencia_app`, `ENABLE ROW LEVEL SECURITY`, and `CREATE POLICY company_isolation` for all three new tables |
| Auth & company plugins | `apps/api/src/plugins/auth.ts`, `company.ts` | Use `accountOf(request)`, `companyOf(request)`, `can(account, ...)` and route `config: { access: { permission: ... } }` |

### Integration Points

| System | Integration Method |
| --- | --- |
| `apps/api/src/app.ts` | Register `mediationRoutes` alongside `ticketActionRoutes` and `conversationRoutes` |
| `apps/api/src/db/schema.ts` | Add `mediation`, `agreement`, and `agreementAcceptance` tables with composite FKs to `company`, `ticket`, `employee`, and `conversation` |
| `apps/api/drizzle/` | Generate Drizzle schema migration (`0009_mediation_agreements.sql`) + custom RLS migration (`0010_mediation_agreements_rls.sql`) |
| `apps/api/test/tenancy.integration.test.ts` | Automatic RLS coverage check verifies every company-owned table has `company_isolation` policy |

---

## Components

### Database Schema & Migrations
- **Purpose**: Persist mediations, settlement agreements, and per-party acceptances with database-level invariants and tenant isolation.
- **Location**: `apps/api/src/db/schema.ts`, `apps/api/drizzle/0009_*.sql`, `apps/api/drizzle/0010_*.sql`
- **Dependencies**: `company`, `ticket`, `employee`, `conversation` tables; enums from `@residencia/contracts`.
- **Reuses**: `companyOwner`, `oneOf`, `nullOrOneOf`, `values`, `timestamptz` helpers in `apps/api/src/db/schema.ts`.

### Mediation Domain Logic (`service.ts`)
- **Purpose**: Plain functions implementing all mediation and agreement state transitions, authorization checks, SHA-256 hashing, expiration checks, and atomic updates to ticket/conversation/events/notifications.
- **Location**: `apps/api/src/modules/mediation/service.ts`
- **Interfaces**:
  - `listMediations(tx, account, query): Promise<MediationPage>`
  - `listTicketMediations(tx, account, ticketId): Promise<MediationResponse[]>`
  - `forwardToMediation(tx, companyId, account, ticketId, body): Promise<MediationResponse>`
  - `acceptMediation(tx, companyId, account, mediationId): Promise<MediationResponse>`
  - `refuseMediation(tx, companyId, account, mediationId, body): Promise<MediationResponse>`
  - `closeMediation(tx, companyId, account, mediationId, body): Promise<MediationResponse>`
  - `listTicketAgreements(tx, account, ticketId): Promise<AgreementResponse[]>`
  - `createAgreement(tx, companyId, account, ticketId, body): Promise<AgreementResponse>`
  - `answerAgreement(tx, companyId, account, agreementId, body): Promise<AcceptAgreementResponse>`
  - `recordNoAgreement(tx, companyId, account, ticketId, body): Promise<NoAgreementResponse>`
- **Dependencies**: Drizzle `Executor`, `node:crypto` (`randomUUID`, `createHash`), `@fastify/sensible` `httpErrors`.
- **Reuses**: `canReadTicket`, `readableTicketsCondition`, `can`.

### Mediation HTTP Routes (`routes.ts`)
- **Purpose**: Thin Fastify plugin declaring all 10 routes with Zod schemas from `@residencia/contracts` and permission guards.
- **Location**: `apps/api/src/modules/mediation/routes.ts`
- **Interfaces**: `export const mediationRoutes: FastifyPluginAsyncZod`
- **Dependencies**: `service.ts`, `withCompany`, `accountOf`, `companyOf`.
- **Reuses**: Route schema and error conventions from `modules/tickets/actions.ts`.

### Conversation Write Permission Alignment
- **Purpose**: Allow mediators holding `MEDIATION_CONDUCT` (assigned as `ticket.assigneeId` or `mediation.mediatorId`) to reply in `MEDIATION` conversations alongside `TICKET_RESPOND`.
- **Location**: `apps/api/src/modules/conversations/routes.ts`
- **Dependencies**: Existing `conversation` and `ticket` rows.
- **Reuses**: Existing `POST /api/conversations/:id/messages` handler.

---

## Data Models

### `mediation` table

```typescript
// Columns in apps/api/src/db/schema.ts
{
  id: uuid('id').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
  companyId: uuid('company_id').notNull(),
  ticketId: uuid('ticket_id').notNull(),
  mediatorId: uuid('mediator_id'),
  conversationId: uuid('conversation_id'),
  status: varchar('status', { length: 24, enum: values(MediationStatus) }).notNull(),
  refusalJustification: varchar('refusal_justification', { length: 1000 }),
  responseDeadlineAt: timestamptz('response_deadline_at'),
  startedAt: timestamptz('started_at'),
  closedAt: timestamptz('closed_at'),
  createdAt: timestamptz('created_at').notNull(),
  updatedAt: timestamptz('updated_at').notNull(),
}
```

**Constraints & Indexes**:
- `UNIQUE (company_id, id)` (referenced by `agreement`)
- Composite FKs: `(company_id, ticket_id) -> ticket`, `(company_id, mediator_id) -> employee`, `(company_id, conversation_id) -> conversation`
- Partial unique index `mediation_one_active_per_ticket_unique` on `(company_id, ticket_id) WHERE status IN ('FORWARDED', 'IN_PROGRESS', 'AGREEMENT_PENDING')`
- CHECKs: `status` in `MediationStatus.options`; `(status = 'REFUSED') = (refusal_justification IS NOT NULL)`; `status IN ('REFUSED', 'CLOSED') = (closed_at IS NOT NULL)`; `started_at IS NULL OR closed_at IS NULL OR closed_at >= started_at`
- Indexes: `(company_id, ticket_id, created_at)`, `(company_id, status)`

### `agreement` table

```typescript
{
  id: uuid('id').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
  companyId: uuid('company_id').notNull(),
  ticketId: uuid('ticket_id').notNull(),
  mediationId: uuid('mediation_id'),
  terms: text('terms').notNull(),
  termsHash: char('terms_hash', { length: 64 }).notNull(),
  status: varchar('status', { length: 16, enum: values(AgreementStatus) }).notNull(),
  acceptanceDeadlineAt: timestamptz('acceptance_deadline_at').notNull(),
  createdAt: timestamptz('created_at').notNull(),
  effectiveAt: timestamptz('effective_at'),
}
```

**Constraints & Indexes**:
- `UNIQUE (company_id, id)` (referenced by `agreement_acceptance`)
- Composite FKs: `(company_id, ticket_id) -> ticket`, `(company_id, mediation_id) -> mediation`
- CHECKs: `status` in `AgreementStatus.options`; `terms_hash ~ '^[0-9a-f]{64}$'`; `(status = 'EFFECTIVE') = (effective_at IS NOT NULL)`
- Index: `(company_id, ticket_id, created_at)`

### `agreement_acceptance` table

```typescript
{
  id: uuid('id').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
  companyId: uuid('company_id').notNull(),
  agreementId: uuid('agreement_id').notNull(),
  party: varchar('party', { length: 16, enum: values(AgreementParty) }).notNull(),
  accepted: boolean('accepted'),
  acceptedAt: timestamptz('accepted_at'),
}
```

**Constraints & Indexes**:
- `UNIQUE (company_id, agreement_id, party)`
- Composite FK: `(company_id, agreement_id) -> agreement`
- CHECKs: `party` in `AgreementParty.options`; `(accepted IS NOT NULL) = (accepted_at IS NOT NULL)`

---

## Error Handling Strategy

| Error Scenario | Handling | User Impact |
| --- | --- | --- |
| Resource missing or outside caller's `canReadTicket` scope / other company | `httpErrors.notFound('...')` (`404`) | Uniform not-found; prevents cross-tenant or cross-sector existence leaks |
| Caller lacks required permission or wrong account kind | `httpErrors.forbidden('...')` (`403`) | Clear authorization denial |
| Invalid state transition, concurrent version mismatch, duplicate active mediation, wrong `termsHash`, or expired deadline | `httpErrors.conflict('...')` (`409`) | Frontend displays conflict alert and can reload fresh state |
| Invalid payload, past `acceptanceDeadlineAt`, or mismatched `mediationId` | `httpErrors.badRequest('...')` (`400`) | Zod or explicit validation error rendered on form |
| Unique constraint violation (`23505`) on concurrent active mediation insert | Catch PG code `23505` and throw `httpErrors.conflict('An active mediation already exists for this ticket')` | Safe race handling under concurrent requests |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| `ticket_event.note` is limited to `varchar(500)` while `RefuseMediationRequest.justification` allows up to 1000 chars | `apps/api/src/db/schema.ts:366` | Writing raw `justification` into `ticket_event.note` would fail with PG string truncation error (500) | Store full justification in `mediation.refusal_justification` (`varchar(1000)`) and truncate/omit or slice to 500 chars for `ticket_event.note` |
| `ticket_actions.ts` only allows `route`/`assign` on `OPEN` (`SUBMITTED`, `ROUTED`, `IN_SERVICE`) | `apps/api/src/modules/tickets/actions.ts:30` | If a ticket stayed in `IN_MEDIATION` after refusal/no-agreement, staff could not re-route or reassign it | By returning `ticket.status` to `IN_SERVICE` on refusal and no-agreement, existing actions continue working seamlessly |
| `POST /api/tickets/:id/agreements` returns `AgreementList` in `apps/web/src/features/mediation/api.ts` using a local `z.array(AgreementResponse)` | `apps/web/src/features/mediation/api.ts:23` | No issue if API returns `AgreementResponse[]` (`z.array(AgreementResponse)`); keep response shape exact | Define `AgreementList` (or `z.array(AgreementResponse)`) matching `apps/web/src/features/mediation/api.ts` |
| New company-owned tables without RLS break `tenancy.integration.test.ts` | `apps/api/test/tenancy.integration.test.ts:226` | CI/tests fail if any table with `company_id` lacks `company_isolation` policy | Add custom RLS migration (`0010`) in the same schema phase and run `tenancy.integration.test.ts` immediately |

---

## Tech Decisions (only non-obvious ones)

| Decision | Choice | Rationale |
| --- | --- | --- |
| Dedicated tables vs. event-only mediation | Dedicated `mediation`, `agreement`, and `agreement_acceptance` tables (register as `AD-003` in `.specs/STATE.md`) | Directly models `MediationResponse` and `AgreementResponse` fields, enables indexed queue queries, partial unique constraint for single active mediation, and atomic per-party acceptance tracking |
| `termsHash` verification | Compute `createHash('sha256').update(terms, 'utf8').digest('hex')` on creation and compare with `timingSafeEqual` / exact match on acceptance | Guarantees the consumer accepts the exact text displayed on screen |
| Lazy expiration on `PENDING` agreements | Derive `EXPIRED` when `status === 'PENDING' && acceptanceDeadlineAt < now` on read, and persist `status = 'EXPIRED'` or return `409` on write | Deterministic deadline enforcement without introducing a background worker dependency |
