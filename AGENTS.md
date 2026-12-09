# Repository guidance

## Project and stack

ODRCOM Residencia is a TypeScript backend on Node 24, in a pnpm workspace
driven by Turborepo. The API is `apps/api` (Fastify 5, Zod 4 through
`fastify-type-provider-zod`, Drizzle ORM over PostgreSQL with `node-postgres`,
`@fastify/session` with Redis, `openid-client` for Gov.br, the AWS SDK for S3).
`packages/contracts` holds the Zod request/response schemas the API and its
clients share, and `packages/tsconfig` the compiler settings. `apps/web` is the
React frontend (Vite, Tailwind, shadcn); its conventions are in
[apps/web/AGENTS.md](apps/web/AGENTS.md). Read each `package.json` for
authoritative versions. TypeScript is pinned to 6.0 because `typescript-eslint`
does not support 7 yet.

The project was ported from Java/Spring Boot, and that tree has been removed;
it survives only in git history before the port. The Node code is
authoritative. Dependency presence does not mean a feature
is implemented: the HTTP surface is authentication, attachments, ticket
submission, list, detail and andamento, the staff ticket actions (route, assign,
priority, resolution-path, resolve, close), mediation and agreements, conversations and
messages, notifications, the category list, optional AI assistance and
the administration of employees, roles, categories and sectors; the rest of the
chamado model is schema only.

## Product flows and planning

Read [userflows.png](userflows.png) for the intended product journeys and
[TODO.md](TODO.md) for the implementation backlog and unresolved decisions.
The image was visually reviewed across all six flows. It describes intended
behavior, not completed functionality or a finalized database/API design.
The original is 26848 × 11840 pixels; if an image viewer cannot open it, inspect
a reduced overview and readable crops of each flow without changing the original.

**Confirmed product model:** a hosted self-service with many companies in one
database. This supersedes the earlier "one company per database, no `companyId`"
decision (and its schema-per-tenant direction); do not restore it.

- **Isolation** is a shared schema with `company_id` on every company-owned
  table (`role`, `consumer`, `sector`, `employee`, `category`, `ticket`,
  `ticket_event`, `conversation`, `message`, `attachment`), enforced by
  PostgreSQL row-level security, not by `WHERE company_id` in queries.
  References are composite foreign keys, `(company_id, x_id)` to the parent's
  `(company_id, id)`, so no row can point into another company even for a
  writer that bypasses RLS. Uniques are per company; random values (access-key
  selector, tracking code, storage key) stay global.
- **A request names its company** with the `X-Company: <slug>` header
  (`COMPANY_HEADER_NAME` in the contracts), resolved by `plugins/company.ts`
  before the access hook. Gov.br start is a browser navigation and takes
  `?company=<slug>` instead. Opt a route out with `config: { company: 'none' }`;
  `signed-url` routes are exempt without it. A route a browser opens as a plain
  link may opt in with `config: { company: 'query' }`, which reads `?company=` only
  when the header is absent (`GET /api/attachments/:id/content` and WebSocket endpoints do).
- **Public self-signup creates companies** (`POST /api/companies`): the company,
  its three seeded roles and its first administrator, in one transaction.
- A session carries its `companyId` and counts as signed out under any other
  company's header. One browser cookie serves one company at a time.
- The `company` table holds `slug`, `legal_name`, `trade_name` and `cpf_cnpj`
  (not unique: see TODO.md). Branding and configuration tables, filiais and
  custom domains are not built.

Administrators manage their company's branding (logo, UI colors, texts, terms,
channels). “Empresa” in the diagram describes internal operations; here it is
also the tenant.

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
Identified consumers use email and password. Employees sign in with their CPF
and a password within their company; Gov.br is an optional extra way in when a
client is configured. There is no single user table.

**Confirmed staff login (2026-12-09):** CPF and password. The earlier "staff hold
no password and sign in through Gov.br" decision assumed the project could obtain
Gov.br credentials; it cannot (the Login Único integration is for public bodies),
so it is dropped. Do not restore Gov.br as the only staff login.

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
kinds, and the `mediation`, `agreement` and `agreement_acceptance` tables hold
what the phase needs beyond the andamento (at most one active mediation per
chamado). A conversation is `Conversation`, the diagram's *conversa*, one per ticket
per `ConversationType` (`ATTENDANCE`, `MEDIATION`) so mediation messages stay
separable. Do not assume the `ticket` or `conversation` tables already implement any
complete flow: this is the model and its persistence. Filing a chamado, reading it
and its andamento, the staff actions (route, assign, priority, resolution-path,
resolve, close, under the state machine documented in `modules/tickets/actions.ts`),
mediation and agreements (`modules/mediation`), conversations' messages and the
survey have routes. The diagram's “gov” login does not specify an
identity provider or protocol. Sticky notes are proposed additions or questions;
preserve that distinction in planning. Screen lists describe frontend needs;
this repository should implement their backend contracts.

When implementing a flow, account for its actor, access scope, state transitions,
persistence, and failure paths. Anonymous tracking does not imply public access
to all cases. Only explicitly allowlisted auth/health endpoints are public;
future anonymous ticket endpoints must enforce tracking-code access. For
identified consumers, `trackingCode` is an identifier, not a credential: holding
it must not authorise signing into an email+password account. Anonymous
consumers, by contrast, may submit at most one chamado (`409` on a second
submission), and filing that chamado binds their return credential
(`consumer.key_selector` / `key_verifier_hash`) to the same `XXXX-XXXX-XXXX`
tracking code so the flow centers on a single code shown at completion.
Mark TODO items complete only after their
behavior is implemented and verified; record unresolved product decisions rather
than silently inventing rules. Backlog order is proposed, not an agreed release scope.

## Code layout and conventions

`apps/api/src` is organized by feature, the way Fastify apps usually are:

- `app.ts` registers plugins and modules; `main.ts` reads configuration,
  migrates and listens. `buildApp` takes its database, Redis, storage and
  Gov.br client as arguments, so tests build it with their own.
- `config.ts`: every environment variable, parsed with Zod at startup; the
  `Config` type is inferred from it. Add new settings here and to
  `apps/api/.env.example`, and never read `process.env` elsewhere.
- `db/schema.ts`: the Drizzle schema, the single source migrations are
  generated from. Ids are application-assigned UUIDs; every table has a
  `version` that updates must match and increment (see `resolveGovLogin`).
  Tables reference each other by composite `(company_id, id)` keys. Rules that
  must hold whoever writes a row are `CHECK` constraints beside their columns,
  with allowed-value lists built from the contracts enums. `db/index.ts` holds
  the client, the migration runner and `withCompany`. A new company-owned table
  needs `company_id`, `UNIQUE (company_id, id)` if referenced, composite FKs,
  and a migration that grants it to `residencia_app` and enables RLS with the
  `company_isolation` policy (copy `drizzle/0004`; a test fails without it).
- `apps/api/drizzle/`: generated SQL migrations and drizzle-kit's snapshots.
  Change the schema, then `pnpm --filter @residencia/api db:generate --name
  <change>`, and review the SQL (a NOT NULL column on a table with rows needs a
  backfill). Never edit a migration applied to a shared database. RLS and
  roles are custom SQL (`generate --custom`), which drizzle-kit does not model.
- `plugins/`: cross-cutting Fastify plugins. `db` decorates `app.db`,
  `app.redis` and `app.config`; `session` (cookie, Redis store, CSRF, `signIn`,
  `signOut`); `company` (`request.company` from `X-Company`); `auth` (the access
  hook and `request.account`); `errors`; `rate-limit` (keyed by account, or by
  IP with `keyBy: 'ip'`, which the credential and signup endpoints need so a
  minted account cannot reset a limit); `storage` (decorates `app.storage`).
- `modules/<feature>/`: a feature's routes plus plain functions holding its
  logic: `auth`, `companies`, `permissions` (bits, and the lockout guard in
  `lockout.ts`), `tickets`, `categories` (the public list and its admin routes),
  `sectors`, `employees`, `roles`, `notifications`, `attachments`, `mediation`,
  `ai` (the assistance routes; providers, redaction and the mock live in
  `src/ai/`). Functions take what they need (an `Executor`, or
  `Pick<FastifyInstance, …>` plus a `companyId`) and an `Account`; no service
  classes, no single-implementation interfaces. `canReadTicket` in
  `modules/tickets/access.ts` is the only place scope is enforced so far: reuse
  it for ticket reads rather than writing a second rule. Lists use its SQL form,
  `readableTicketsCondition`, kept in step with it by a test.
- `storage/`: the `Storage` interface and its local and S3-compatible
  implementations; `app.storage` is wrapped by `guardStorage` so its errors log as class names. Both must pass `test/storage/storage-contract.ts`.
- `lib/`: small generic helpers; `lib/redis/` holds the queue, topic and cache
  factories (prefixes from `REDIS_NAMESPACE`): `queue` and `worker-runner` back
  notification dispatch, and `topic` backs live WebSocket streams.
- `packages/contracts/src`: request and response schemas and the enums. Every
  response is declared there; the serializer strips anything a schema omits.
  Never derive them from the database schema, which would publish columns such
  as `password_hash`.

Throw `httpErrors` from `@fastify/sensible` (`httpErrors.notFound('…')`);
the error plugin turns any 4xx into an `ApiError` with that message and hides
anything else behind a logged 500. Comments are lean: only where the reason is
not obvious from the code, such as a security decision or a database rule.

ES modules throughout, with extensionless relative imports
(`moduleResolution: "bundler"`): `tsc` only type-checks, `tsdown` builds each
package into `dist/` (the API as a bundle with `main.js` and `migrate.js`
entries, dependencies external), and tsx, Vitest and drizzle-kit resolve the
paths in development. Code cannot assume where it sits on disk at runtime,
since the bundle moves it: resolve files by searching upward, as
`migrationsFolder()` does. Two-space indentation, single quotes, 100 columns:
Prettier owns formatting, and ESLint runs `typescript-eslint`'s strict
type-checked rules. Do not introduce another ORM or query builder incidentally.

## HTTP behavior

The access hooks run in this order: company resolution (`X-Company`; `404
Company not found` if missing, malformed, unknown or disabled, whatever the
path), CSRF on unsafe methods (`403`), authentication (`401`, which includes a
session issued for another company, and an account that is disabled or gone),
then permission (`403`). Company comes
first so the 404 is uniform and maps no paths; a visitor naming a real company
still gets `401` for unknown paths. `GET /health`, `GET /api/auth/csrf`, `POST
/api/auth/logout`, `POST /api/companies`, the Gov.br start and callback and
`signed-url` routes need no company; `GET /api/attachments/:id/content` takes the
company from `?company=<slug>` when the header is absent (the query never works
on another route, and the session must still belong to that company).

Every query on a company-owned table in the request path runs inside
`withCompany(app.db, companyOf(request).id, (tx) => …)`, which is what makes
RLS apply; still set `companyId` explicitly on inserts. Never take a company id
from a request body or a path. Work that must survive an error being thrown
(deleting a rejected upload before replying) needs its own `withCompany` call,
since a throw rolls the transaction back. The only code that deliberately runs
as the owner, across companies, is company lookup by slug or id, signup
(`createCompany`), migrations and attachment maintenance (`sweepExpiredUploads`,
`hashUploadedFiles`). Attachment storage keys are
`companies/<companyId>/tickets/<ticketId>/<id>`.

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
unsafe method, then authentication, then permission. `access: 'signed-url'`
exempts a route from both session and CSRF and is only for storage URLs, whose
signature is the authorization.

Attachment bytes never pass through the API: clients get a presigned upload
URL, PUT to storage, then confirm; downloads redirect to a short-lived URL.
See the README's Attachments API before changing that flow.

Sessions are `@fastify/session` with a Redis store, cookie `SESSION`, keys
`residencia:session:sessions:<id>`, separate from WebSocket pub/sub channels.
Security sessions are unrelated to the `conversation` table.

Unauthenticated visitors have no account at all. GET `/api/auth/session`
exposes their state without creating a session; GET `/api/auth/csrf` creates a
session-backed CSRF token on demand. GET `/api/auth/me` requires login.
Chamado submission (`POST /api/tickets`, with an optional `Idempotency-Key`) and
the signed-in consumer's own list exist; tracking by code is not implemented.

## Account model and authentication

There are three ways in, and none of them can produce staff access:

- **Identified consumer** — POST `/api/auth/register` then `/api/auth/login`
  with email and password (Argon2id). Public registration creates only consumers.
- **Anonymous consumer** — POST `/api/auth/anonymous` mints a consumer with no
  identity, returns an `AccessKey` **once**, and signs them in. POST
  `/api/auth/key` signs them back in later.
- **Employee** — POST `/api/auth/staff-login` with CPF and password (Argon2id,
  `employee.password_hash`), matched only within the request's company
  (`loginStaffWithPassword` in `modules/auth/staff.ts`). An unknown CPF, a wrong
  password, an employee with no password, a disabled one and another company's
  all answer the same 401, and an unknown CPF still costs a hash. It shares the
  consumer login's per-IP rate-limit bucket. There is no public staff sign-up:
  the password is set by company signup (first administrator), by an
  administrator creating an employee (`POST /api/admin/employees`, initial
  password) or replacing it (`PUT /api/admin/employees/:id/password`, audited
  without the password). Optionally, Gov.br through OIDC authorization code with
  PKCE (`modules/auth/govbr.ts`) when `GOVBR_CLIENT_ID` is set;
  `AuthSessionResponse.staffSignIn` (`GOVBR | NONE`) tells the frontend whether
  to offer it beside the password form. The simulated login
  (`STAFF_LOGIN_SIMULATION`) is gone; never add a way in that trusts a typed CPF
  alone. `pnpm --filter @residencia/api seed:demo` creates the `demo-residencia`
  company with fake staff whose password is `DEMO_STAFF_PASSWORD`.

Any signed-in account with a password changes it through POST
`/api/auth/password` (current and new password; a wrong current one is 400).
Changing or resetting a password raises the account's `session_generation`
(`consumer` and `employee` both have one), which ends every other session; the
caller's own session is re-issued.

The anonymous access code uses the `XXXX-XXXX-XXXX` unambiguous tracking-code
alphabet and is stored via a derived selector (`consumer.key_selector` is a
domain-separated, truncated SHA-256 digest for indexed O(1) lookup) and a
hashed verifier (`key_verifier_hash` is the SHA-256 of the canonical code), so
neither database column stores the credential in the clear. An anonymous
consumer may file only one chamado (`POST /api/tickets`), which atomically binds
their `key_selector` and `key_verifier_hash` to that ticket's `trackingCode`
while preserving the rule that `POST /api/auth/key` never signs into identified
accounts. Do not reach for Argon2 there — the lookup needs to stay fast, and
online guessing is mitigated by per-IP rate limiting on `POST /api/auth/key`
(with collision retries in `registerAnonymous`). Only hashes are persisted, so a
lost code cannot be recovered or reissued; say so wherever one is shown. A
malformed code, an unknown selector and a wrong verifier must stay
indistinguishable in the response.

Gov.br authenticates but authorizes nothing: any citizen can hold an account
there. The callback therefore fails the login unless an `employee` row
already exists, matched on the verified CPF claim — never on email, which is
self-asserted and mutable. The subject is bound to the row on first login.
Authorities always come from the employee's role, never from the provider.

Because staff rows must pre-exist, a company's first administrator is created by
its signup (`createCompany`, with the password chosen there); afterwards only
administrators create staff. `BOOTSTRAP_ADMIN_CPF` is gone. Without
`GOVBR_CLIENT_ID` the Gov.br routes are not installed and staff use their
password. Both logins resolve the employee inside one company, so the same
person can be staff in several, with a separate password in each.

Consumers deliberately do not reference the role table. Their capabilities are
`CONSUMER_PERMISSIONS`, fixed in code and not stored in the session, so no
administrator edit can widen them.

## Roles and permissions

Roles are rows in `role`, per company and not an enum, so a company can define
the cargos its own structure needs. Signup creates the three seeded roles from
`SEEDED_ROLES`. `AccessScope` `INSTALLATION` means the whole company. Roles
describe **staff only**. A role carries a
`permission_mask` of `Permission` bits, an `AccessScope`, an
administrator-editable `name`, and — for the three seeded roles only — an
immutable `RoleCode` (`MEDIATOR`, `MANAGER`, `ADMIN`). Look a seeded role up by
`code`, never by `name`, which admins rename. Installation-defined roles have
`code` NULL. `EMPLOYEE` no longer exists: it merged into `MEDIATOR`.

`Permission` bit positions are persisted, so they are a database contract.
Never renumber a constant and never reuse a retired one; gaps are intentional.
`PERMISSION_BITS` in `modules/permissions/permissions.ts` is checked against the
contracts enum at compile time, `test/modules/permissions/permissions.test.ts` pins every
bit, and the persistence tests compare the roles a company is created with
against `SEEDED_ROLES`. The column is a signed BIGINT, so bits 0–62 are
usable; past that the mask needs a different carrier, not a wider guess.

A permission states the verb and `AccessScope` bounds the object, so neither
alone is the authorization decision. `STAFF_MANAGE` at `SECTOR` manages staff
in the actor's own sector; the same permission at `INSTALLATION` manages
anyone. Route and method security check the verb only — services must still
bound the object by scope. Only ticket reads and the sector routes do so:
`POST` and `PATCH /api/company/sectors` need `SECTOR_MANAGE`, and a holder whose
role is not `INSTALLATION`-scoped edits only their own sector and creates none;
`GET` lists every sector, the full list, to any employee account of the company
(decided from the account kind, not a permission or the scope), because staff
need it to route work; this read exception is deliberate. Consumers get 403.
`/api/admin/` is company-wide by definition.

Because installation-defined roles have no compile-time name, authorization
rules are written against permissions, not cargos: `/api/admin/` requires
`INSTALLATION_CONFIGURE`, never a role code. Do not add rules that branch on
`roleCode`.

Editing roles at runtime can lock an installation out of its own admin surface.
Seeded roles are marked `system_role`, keep their `code` when renamed, and have
no delete route. `modules/permissions/lockout.ts` refuses (409) any edit that
leaves no enabled employee whose role holds `INSTALLATION_CONFIGURE`: disabling an
employee, changing an employee's role, replacing a role's permissions. A write
that can remove an administrator takes a per-company advisory lock
(`lockAdministrators`) before reading, and counts the administrators left
(`assertAdministratorRemains`) before committing, in the same transaction; the
lock is what stops two requests each removing a different one of the last two.
Any new route that can lower that count must do the same. A role may hold
`INSTALLATION_CONFIGURE` only with the `INSTALLATION` scope: the roles routes refuse
(409) adding the bit to a role of another scope and moving a role that holds it off
`INSTALLATION` (a scope narrowing takes the same lock), the `role` table has a
CHECK for it (`role_configure_needs_installation_scope`, its mask built from
`PERMISSION_BITS`), and the guard counts only enabled employees whose role holds the
bit at `INSTALLATION` scope.

Admin routes (`modules/employees`, `roles`, `categories`) never return the CPF
and read nothing from a request body but fields the contracts declare. A
reference in a body (`roleId`, `sectorId`, `defaultSectorId`) to a row of
another company or none is `400`; an id in the path is `404`. Updates read the
row, then `UPDATE … WHERE version = <read>`, and answer `409` when it changed
in between. Their responses carry `version`, and a PATCH (or the role permissions
PUT) may send the one it read: a mismatch is `409` with code `VERSION_CONFLICT`
(`assertExpectedVersion` in `lib/expected-version.ts`), and the admin screens always
send it.

Login replaces the session (`establishSession`), which rotates its id and
discards the CSRF secret with it; the principal stored in Redis never carries a
password, hash, key or CPF. Logout is POST and requires CSRF. Keep CSRF enabled for
anonymous writes too. Session cookies are HttpOnly, SameSite=Lax, Secure by
default, with a 30-minute inactivity timeout; behind a TLS-terminating proxy
`TRUST_PROXY=true` is required or the Secure cookie is never issued. Set
`SESSION_COOKIE_SECURE=false` only for local HTTP development. Passwords are
Argon2id hashes in PHC format through Node's built-in `crypto.argon2`, so Node
24.7 or later is required; return contract responses, never rows or principals.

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

The API migrates at startup by default (`DATABASE_MIGRATE_ON_START`). AI
assistance is optional and set per company: each administrator picks the
provider, model and an optional custom HTTPS endpoint and brings the company's
own key, sealed with `AI_SECRETS_KEY` (`modules/ai/settings.ts`, never
returned); `AI_PROVIDER` is only the fallback for a company without settings,
`disabled` or the local `mock`. `src/ai/` holds the mock and Gemini,
OpenAI-compatible and Anthropic clients over plain `fetch`, with no SDK
dependency; a custom endpoint is called through `ai/endpoint-guard.ts`, which
refuses private addresses at connection time. Free text is redacted
(`ai/redact.ts`) before it reaches a remote provider, prompts never carry
names, e-mails, CPFs, tracking codes or keys, and neither prompts, responses
nor keys are logged. Every result is a suggestion a person applies; the API
never changes a chamado or sends a message from one. See the README's AI
assistance section.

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
every migration. Tests clear every table, companies and roles included, and use the Redis namespace
`residencia:test:session`; do not run concurrent suites against the same test
database. Requests go through `app.inject` with a cookie-keeping `Browser`
(`test/support/harness.ts`), which creates a company and sends it as `X-Company`
(`harness.browser()`; fixtures take a `companyId`), so sessions really
round-trip through Redis and no login is mocked; staff sign in through a
test-only route that establishes the session a staff login would, within
the request's company. The test database user is a superuser and so bypasses
RLS: only code inside `withCompany` is secured, and `tenancy.integration.test.ts`
fails if that stops being true. The harness turns attachment maintenance off;
tests call `sweepExpiredUploads` and `hashUploadedFiles` directly. Add focused
behavior tests for substantive changes.

For documentation-only edits, review accuracy and whitespace; a full build
is unnecessary. Report checks actually run and distinguish existing blockers
from failures introduced by the change.

## In-progress state observed during initial review

Recheck these observations before relying on them; they describe the working
tree when this guide was last revised, not permanent architectural requirements.

- The Node port is complete for what the Java build implemented: auth, Gov.br
  login, roles, the chamado schema and attachments, with every Java test ported.
  The Java tree has been removed.
- Migrations restarted with the port: `0000_baseline` equals the Java build's
  Flyway V7 schema without the unused `company` table, `0001_seed_roles` seeded
  the three staff roles (global, and removed or adopted by 0003),
  `0002_presigned_uploads` adds the attachment upload status,
  `0003_multi_company` adds `company` and `company_id` everywhere (backfilling a
  `default` company for databases with data), and
  `0004_company_row_level_security` adds the `residencia_app` role and policies.
  A Flyway-created database cannot be migrated in place. Company branding and
  configuration, filiais and custom domains are not modelled yet.
- Drizzle was chosen over Prisma after trialling Prisma 8's release candidate,
  which rejected every hand-written CHECK constraint as a failed migration. Do
  not swap the ORM without re-running that check.
- The chamado model has routes for attachments, ticket submission, list,
  detail and events, the staff actions, conversations' messages
  (`modules/conversations`), mediation and agreements (`modules/mediation`),
  notifications and the category list. The staff actions and mediation steps
  follow the state machine in `modules/tickets/actions.ts`; an agreement taking
  effect resolves the chamado, closes its mediation and opens the survey. The Java build's unused
  sector DTOs and `Collaborator` class were not ported.
- Attachments upload through presigned URLs with a confirmation step, an
  expiry sweep and background hashing (see README). The S3 path is tested
  against MinIO only, not R2 or AWS. Deletion and anonymous access by tracking
  code do not exist.
- Nothing models the satisfaction survey. Every flow ends `Resolução do caso →
  Pesquisa de satisfação → Caso encerrado`, but the diagram specifies sequence
  only, so any rating scale would be invented. Settle it before modelling it.
- Consumers recover a password through an e-mailed, single-use link
  (`modules/auth/password-reset.ts`); a reset raises `consumer.session_generation`,
  which ends every older session. Its e-mail bypasses `notification_outbox` on
  purpose, since the link carries the token. Staff are provisioned through
  `POST /api/admin/employees` with an initial password the administrator hands
  over; staff have no e-mailed reset, so a forgotten staff password is replaced
  by an administrator. Only the public credential endpoints are throttled,
  per IP (`AUTH_*_RATE_LIMIT`); other throttling remains.
- Roles can be listed, renamed, rescoped and given new permissions through
  `/api/admin/roles`, but not created or deleted; the lockout guard exists.
  Scope is enforced for ticket reads and sectors only. A signed-in account is
  re-read from the database on every request that resolves a company
  (`modules/auth/current-account.ts`, called by the auth hook): a role or
  permission edit, a scope or sector change, a rename, or disabling the
  employee (or a consumer) takes effect on the next request, and an account
  that is disabled or gone has its session ended and gets 401. The session only
  says who to reload, so there is nothing to revoke. Still open: nothing asks
  Gov.br again, so a citizen the provider has since revoked stays in until an
  administrator disables the row, and the per-request lookup is uncached (one
  join in its own `withCompany` transaction).
- Gov.br login has never run against the real provider and cannot for this
  project: no client is configured, and the confiability level (selo) is not
  checked. Staff sign in with CPF and password. A refused Gov.br login answers
  401 JSON instead of redirecting.
- An anonymous consumer cannot yet attach contact details to stop being
  anonymous, and there is no key rotation or revocation.
- Session principals are validated on read, so a shape change only signs
  affected sessions out; no Redis flush is needed on deploy. The staff
  principal no longer carries the CPF; sessions that still hold it parse (the
  key is dropped) and lose it from Redis on their next request.
- The error plugin logs a failed query as SQLSTATE, constraint, table, schema and
  column only (`databaseErrorLog` in `db/index.ts`): Drizzle's error message and
  `params`, and PostgreSQL's `detail`, carry bound values such as a CPF, and the
  logger's serializer walks `cause`. Log database errors through that, never raw.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
