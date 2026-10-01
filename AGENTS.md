# Repository guidance

## Project and stack

ODRCOM Residencia is a TypeScript backend on Node 24, in a pnpm workspace
driven by Turborepo. The API is `apps/api` (Fastify 5, Zod 4 through
`fastify-type-provider-zod`, Drizzle ORM over PostgreSQL with `node-postgres`,
`@fastify/session` with Redis, `openid-client` for Gov.br, the AWS SDK for S3).
`packages/contracts` holds the Zod request/response schemas the API and its
clients share, and `packages/tsconfig` the compiler settings. `apps/web` is
reserved for the frontend another team owns. Read each `package.json` for
authoritative versions. TypeScript is pinned to 6.0 because `typescript-eslint`
does not support 7 yet.

The project was ported from Java/Spring Boot. That tree (`src/`, `pom.xml`,
`mvnw`, `.mvn/`) is still checked in as reference until someone removes it; do
not build on it, edit it, or port further from it without checking the Node
code first, which is authoritative. Dependency presence does not mean a feature
is implemented: the HTTP surface is authentication and attachments, and the
rest of the chamado model is schema only.

## Product flows and planning

Read [userflows.png](userflows.png) for the intended product journeys and
[TODO.md](TODO.md) for the implementation backlog and unresolved decisions.
The image was visually reviewed across all six flows. It describes intended
behavior, not completed functionality or a finalized database/API design.
The original is 26848 × 11840 pixels; if an image viewer cannot open it, inspect
a reduced overview and readable crops of each flow without changing the original.

**Confirmed product model:** one company per database. A deployment serves a
single company, so no table carries a `companyId` scoping column and no query
filters by tenant. This holds whether the company hosts the server itself or
the installation is operated for them: both topologies produce the same schema,
and only a shared database holding several companies would differ. If the
product later becomes a hosted service, the agreed direction is
schema-per-tenant rather than a tenant column, so the same binary serves both.
Do not add `companyId` "for later"; an unfiltered tenant column is not a head
start, because the expensive part of going multi-tenant is auditing every query.

Company is expected to return as a single-row installation identity holding
legal data (`legal_name`, `trade_name`, `cpf_cnpj`) and configuration, with
filiais as an internal subdivision — neither is implemented yet. Administrators
manage installation branding (logo, UI colors, texts, terms, channels).
“Empresa” describes internal operations, not a separate tenant.

| Actor in the diagram | Intended capabilities |
| --- | --- |
| Consumidor não logado | Submit a complaint with category, details, and media; receive a tracking code; consult progress and reply; proceed through resolution, satisfaction survey, and closure. |
| Consumidor logado | Login with email or “gov”; submit and follow personal complaints; converse/respond; use negotiation, mediation, or another resolution path; complete a satisfaction survey. An annotation proposes optional AI suggestions with moderation and an opt-out. |
| Empresa | Describes internal operations rather than an actor: the work below, performed by staff cargos. |
| Funcionário / Mediador | One cargo, not two. On this platform the staff member who works a case is the mediator: access assigned attendances and conversations, respond, update cases, review mediation cases, accept or record refusal, exchange messages, record agreement or absence of agreement, formalize results, and follow resolution through survey and closure. |
| Gerente | Supervises one sector: mediator case work plus staff access control, call routing, and reporting within that sector. |
| Administrador | Manage users, access, permissions, filtered cases and reports, categories, service flows, notifications, installation settings, and branding. Company registration in the diagram is superseded. |

**Confirmed account model:** `Consumer` and `Employee` are separate aggregates,
because they authenticate in unrelated ways. A consumer may be anonymous: every
identity column is nullable and such an account holds only an `AccessKey`.
Identified consumers use email and password. Employees hold no password at all
and sign in through Gov.br. There is no single user table.

**Confirmed chamado model:** the aggregate is `Ticket`, a chamado. The diagram
names the same object `reclamação` or `denúncia` when filed and `caso` once it
is worked, and never opens one from another, so they are one aggregate and
`TicketType` (`RECLAMACAO`, `DENUNCIA`) carries the distinction. `Call` was the
earlier name and is gone.

An `atendimento` is not a row. The staff member working a chamado is its
`assigneeId`, so “Meus atendimentos” is a query over assignment, and every
routing, reply and status change is appended to `TicketEvent`, which is what
“Status/andamento” and “Visualizar andamento” read. Mediation is a phase of the
same ticket rather than its own aggregate, because the staff member who works a
chamado is the mediator; its accept, refuse, agree and formalise steps are event
kinds. A conversation is `Conversation`, the diagram's *conversa*, one per ticket
per `ConversationType` (`ATTENDANCE`, `MEDIATION`) so mediation messages stay
separable. Do not assume the `ticket` or `conversation` tables already implement any
complete flow: this is the model and its persistence, with no service or HTTP
layer over it. The diagram's “gov” login does not specify an
identity provider or protocol. Sticky notes are proposed additions or questions;
preserve that distinction in planning. Screen lists describe frontend needs;
this repository should implement their backend contracts.

When implementing a flow, account for its actor, access scope, state transitions,
persistence, and failure paths. Anonymous tracking does not imply public access
to all cases. Only explicitly allowlisted auth/health endpoints are public;
future anonymous ticket endpoints must enforce tracking-code access. The
`trackingCode` is an identifier, not a credential: it is short enough to
transcribe by hand and is stored in the clear, so holding one must not by itself
authorise reading a chamado. Settle what the lookup endpoint pairs it with
before that endpoint exists.
Mark TODO items complete only after their
behavior is implemented and verified; record unresolved product decisions rather
than silently inventing rules. Backlog order is proposed, not an agreed release scope.

## Code layout and conventions

- `apps/api/src/main.ts`: entry point; reads configuration, migrates, wires and
  listens. `app.ts` builds the Fastify instance from injected dependencies, so
  tests build it with their own.
- `src/config.ts`: every environment variable, parsed with Zod at startup.
  Invalid configuration stops startup listing every problem; add new settings
  here and to `apps/api/.env.example`, never read `process.env` elsewhere.
- `src/db/schema.ts`: the Drizzle schema, the single source migrations are
  generated from. Identifiers are application-assigned UUIDs, timestamps are
  `timestamptz` read as `Date`, and every table carries a `version` that an
  update must match and increment (see `EmployeeAccess.resolveGovLogin`), so
  concurrent writers cannot silently overwrite each other. Tables reference
  each other by id; messages, events and attachments are their own tables.
  Rows that must hold regardless of caller are `CHECK` constraints declared
  beside their columns, and allowed-value lists come from the contracts enums.
- `apps/api/drizzle/`: generated SQL migrations and drizzle-kit's snapshots.
  Change the schema, then `pnpm --filter @residencia/api db:generate --name
  <change>`; hand-write data migrations with `drizzle-kit generate --custom`.
  Never edit a migration that has been applied to a shared database.
- `src/core/domain`: pure domain rules (permissions and their bits, seeded
  roles, access keys, tracking codes, attachment type recognition and filename
  sanitising). No I/O.
- `src/core/services`: business operations. Services take a core `Actor`,
  never a session principal, and throw the errors in `src/core/errors.ts`.
  `canReadTicket` in `ticket-access-policy.ts` is the only place `AccessScope`
  is enforced so far: reuse it for ticket reads rather than writing a second rule.
- `src/core/ports`: `StoragePort` (where attachment bytes live) and
  `PasswordHasher`. Persistence is Drizzle directly, not repository interfaces.
- `src/adapters/storage`: `LocalFileStorage` (`STORAGE_TYPE=local`, the
  default) and `S3FileStorage` (`s3`, AWS or MinIO). Both must pass the shared
  contract in `test/adapters/storage/storage-contract.ts`.
- `src/adapters/security`: the session principal (`AccountPrincipal`, a Zod
  schema validated on every read), the Redis session store, CSRF and session
  helpers, PBKDF2 hashing and the Gov.br OIDC client.
- `src/adapters/http`: routes as Fastify plugins, the access hook
  (`access.ts`), upload spooling and centralized error mapping (`errors.ts`).
- `packages/contracts/src`: request and response schemas and the enums. A
  response the API sends is declared here; the serializer strips anything the
  schema omits. Never derive these from the database schema: that would publish
  columns such as `password_hash` to the frontend.
- `apps/api/test`: Vitest, mirroring `src/`; see Validation below.

Keep route handlers to HTTP concerns, services to business operations, and
mapping rows to responses in the HTTP adapter. ES modules throughout, with
extensionless relative imports (`moduleResolution: "bundler"`): `tsc` only
type-checks, `tsdown` builds each package into `dist/` (the API as a bundle
with `main.js` and `migrate.js` entries, its dependencies left external), and
tsx, Vitest and drizzle-kit resolve the paths in development. Code cannot
assume where it sits on disk at runtime, since the bundle moves it: resolve
files by searching upward, as `migrationsFolder()` does. Two-space indentation, single quotes, 100 columns: Prettier owns formatting, and
ESLint runs `typescript-eslint`'s strict type-checked rules. Do not introduce
another ORM or query builder incidentally.

## HTTP behavior

See [README.md](README.md) for the full contracts. Requests are validated by
the route's Zod schemas; errors are `ApiError(message, fieldErrors)` from
`@residencia/contracts`. Validation errors are `400`, credential failures
`401`, denied access/CSRF `403`, duplicate accounts and state conflicts `409`,
and missing resources `404` — including resources the caller may not read, so
existence is not disclosed. Uploads add `413` for size and `415` for type.

Every route is authenticated unless its config says `access: 'public'`, and
paths no route matches are too, so a visitor gets `401` rather than learning
what exists. A route needing a capability declares
`access: { permission: '…' }`; anything under `/api/admin/` needs
`INSTALLATION_CONFIGURE` whatever it declares, matched on the route pattern so
an encoded path cannot slip past. The access hook checks CSRF first on every
unsafe method, then authentication, then permission.

Sessions are `@fastify/session` with a Redis store, cookie `SESSION`, keys
`residencia:session:sessions:<id>`, separate from future WebSocket signalling.
Security sessions are unrelated to the `conversation` table.

Unauthenticated visitors have no account at all. GET `/api/auth/session`
exposes their state without creating a session; GET `/api/auth/csrf` creates a
session-backed CSRF token on demand. GET `/api/auth/me` requires login.
Chamado submission and tracking are not implemented yet.

## Account model and authentication

There are three ways in, and none of them can produce staff access:

- **Identified consumer** — POST `/api/auth/register` then `/api/auth/login`
  with email and password (PBKDF2). Public registration creates only consumers.
- **Anonymous consumer** — POST `/api/auth/anonymous` mints a consumer with no
  identity, returns an `AccessKey` **once**, and signs them in. POST
  `/api/auth/key` signs them back in later.
- **Employee** — Gov.br only, through OIDC authorization code with PKCE
  (`adapters/security/govbr.ts`). Employees have no `password_hash` column.

The access key is split into a selector and a verifier because a stored value
must be both hashed and findable: a per-row salted hash cannot be looked up
without scanning the table. `consumer.key_selector` is the indexed clear half
and `key_verifier_hash` is SHA-256 of the secret half. Do not reach for PBKDF2
there — the verifier is 256 bits from a `SecureRandom`, so there is no offline
guessing attack for a slow KDF to defend against, and the lookup must stay
cheap. Only the hash is persisted, so a lost key cannot be recovered or
reissued; say so wherever one is shown. A malformed key, an unknown selector
and a wrong verifier must stay indistinguishable in the response.

Gov.br authenticates but authorizes nothing: any citizen can hold an account
there. The callback therefore fails the login unless an `employee` row
already exists, matched on the verified CPF claim — never on email, which is
self-asserted and mutable. The subject is bound to the row on first login.
Authorities always come from the employee's role, never from the provider.

Because staff rows must pre-exist, nothing in the running application can create
the first administrator. `BOOTSTRAP_ADMIN_CPF` provisions one at startup; it
only ever creates, and never raises an existing employee's role. Without
`GOVBR_CLIENT_ID` the Gov.br routes are not installed and staff cannot sign in
at all.

Consumers deliberately do not reference the role table. Their capabilities are
`CONSUMER_PERMISSIONS`, fixed in code and not stored in the session, so no
administrator edit can widen them.

## Roles and permissions

Roles are rows in `role`, not an enum, so an installation can define the cargos
its own structure needs. Roles describe **staff only**. A role carries a
`permission_mask` of `Permission` bits, an `AccessScope`, an
administrator-editable `name`, and — for the three seeded roles only — an
immutable `RoleCode` (`MEDIATOR`, `MANAGER`, `ADMIN`). Look a seeded role up by
`code`, never by `name`, which admins rename. Installation-defined roles have
`code` NULL. `EMPLOYEE` no longer exists: it merged into `MEDIATOR`.

`Permission` bit positions are persisted, so they are a database contract.
Never renumber a constant and never reuse a retired one; gaps are intentional.
`PERMISSION_BITS` in `core/domain/permission.ts` is checked against the
contracts enum at compile time, `test/core/domain/permission.test.ts` pins every
bit, and the persistence tests compare the rows `drizzle/0001_seed_roles.sql`
seeds with `SEEDED_ROLES`. The column is a signed BIGINT, so bits 0–62 are
usable; past that the mask needs a different carrier, not a wider guess.

A permission states the verb and `AccessScope` bounds the object, so neither
alone is the authorization decision. `STAFF_MANAGE` at `SECTOR` manages staff
in the actor's own sector; the same permission at `INSTALLATION` manages
anyone. Route and method security check the verb only — services must still
bound the object by scope, which is not yet implemented anywhere.

Because installation-defined roles have no compile-time name, authorization
rules are written against permissions, not cargos: `/api/admin/` requires
`INSTALLATION_CONFIGURE`, never a role code. Do not add rules that branch on
`roleCode`.

Editing roles at runtime can lock an installation out of its own admin surface.
Seeded roles are marked `system_role` and must not be deletable, and a service
must refuse any edit leaving no enabled account with `INSTALLATION_CONFIGURE`.
That guard is not implemented yet.

Login replaces the session (`establishSession`), which rotates its id and
discards the CSRF secret with it; the principal stored in Redis never carries a
password, hash or key. Logout is POST and requires CSRF. Keep CSRF enabled for
anonymous writes too. Session cookies are HttpOnly, SameSite=Lax, Secure by
default, with a 30-minute inactivity timeout; behind a TLS-terminating proxy
`TRUST_PROXY=true` is required or the Secure cookie is never issued. Set
`SESSION_COOKIE_SECURE=false` only for local HTTP development. Passwords are
PBKDF2-HMAC-SHA256 hashes; return contract responses, never rows or principals.

## Local setup and commands

Install Node 24 (`.nvmrc`), pnpm 10 (`corepack enable`), and Docker with
Compose for the supplied PostgreSQL and Redis services.

```sh
pnpm install
docker compose up -d postgres redis
pnpm compose:env     # writes apps/api/.env from the ports Compose assigned
pnpm dev             # contracts in watch mode and the API with reload
pnpm build           # every package to dist/
pnpm test            # unit and integration tests
pnpm typecheck
pnpm lint
pnpm format:check
pnpm --filter @residencia/api db:generate --name <change>   # after editing schema.ts
pnpm --filter @residencia/api db:check                      # schema and migrations agree
```

`compose.yaml` defines PostgreSQL and Redis, plus MinIO behind the `s3`
profile, which the default setup never starts. Compose declares container
ports without fixed host ports; `pnpm compose:env` discovers them, creates the
`residencia` and `residencia_test` databases, and writes the URLs. The Java
build's `mydatabase` holds the old Flyway schema and is not used. Database
credentials in Compose are local development values; keep real ones out of
source control.

The API migrates at startup by default (`DATABASE_MIGRATE_ON_START`). There is
no AI model integration: the Java build declared Google GenAI with chat
disabled, and the port carries no such dependency.

## Validation and working-tree care

Inspect `git status` before editing and preserve existing user changes,
including untracked files and intentional deletions. Keep changes scoped to
the requested task. Do not edit generated output (`dist/`, `.turbo/`,
`drizzle/meta/` other than through drizzle-kit) or IDE metadata.

For behavior changes, run `pnpm test`, `pnpm typecheck` and `pnpm lint`.
Tests live in `apps/api/test` in two Vitest projects: `unit` (`*.test.ts`,
nothing running except the S3 contract, which needs `TEST_S3_ENDPOINT`) and
`integration` (`*.integration.test.ts`, real PostgreSQL and Redis, one file at
a time). The integration setup creates `residencia_test` if missing and applies
every migration. Tests clear every table but `role` and use the Redis namespace
`residencia:test:session`; do not run concurrent suites against the same test
database. Requests go through `app.inject` with a cookie-keeping `Browser`
(`test/support/harness.ts`), so sessions really round-trip through Redis and no
login is mocked; staff sign in through a test-only route that establishes the
session the Gov.br callback would. Add focused behavior tests for substantive
changes.

For documentation-only edits, review accuracy and whitespace; a full build
is unnecessary. Report checks actually run and distinguish existing blockers
from failures introduced by the change.

## In-progress state observed during initial review

Recheck these observations before relying on them; they describe the working
tree when this guide was last revised, not permanent architectural requirements.

- The Node port is complete for what the Java build implemented: auth, Gov.br
  login, roles, the chamado schema and attachments, with every Java test ported.
  The Java tree is still checked in and should be deleted.
- Migrations restarted with the port: `0000_baseline` equals the Java build's
  Flyway V7 schema without the unused `company` table, and `0001_seed_roles`
  seeds the three staff roles. A Flyway-created database cannot be migrated in
  place. A single-row installation identity is expected to replace Company, but
  nothing models Company, filiais, or installation configuration yet.
- Drizzle was chosen over Prisma after trialling Prisma 8's release candidate,
  which rejected every hand-written CHECK constraint as a failed migration. Do
  not swap the ORM without re-running that check.
- The chamado model is schema only, apart from attachments. There is no service
  or route over tickets, conversations, messages, categories or sectors, so
  nothing enforces state transitions or ownership there; `TicketStatus` lists
  the states the diagram draws, not a validated machine. The Java build's
  unused sector DTOs and `Collaborator` class were not ported.
- Attachments have a service and HTTP contract (see README). An orphan-object
  sweep, deletion and anonymous access by tracking code do not exist.
- Nothing models the satisfaction survey. Every flow ends `Resolução do caso →
  Pesquisa de satisfação → Caso encerrado`, but the diagram specifies sequence
  only, so any rating scale would be invented. Settle it before modelling it.
- Password recovery, privileged account provisioning, session revocation on
  account changes, and throttling remain in the backlog.
- Roles are modeled and seeded, but there is no role CRUD surface, no scope
  enforcement outside ticket reads, and no lockout guard.
- Gov.br login has never run against the real provider: no client is
  configured, and the confiability level (selo) is not checked. A refused login
  answers 401 JSON instead of redirecting.
- An anonymous consumer cannot yet attach contact details to stop being
  anonymous, and there is no key rotation or revocation.
- Session principals are validated on read, so a shape change only signs
  affected sessions out; no Redis flush is needed on deploy.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
