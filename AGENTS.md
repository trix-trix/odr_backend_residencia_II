# Repository guidance

## Project and stack

ODRCOM Residencia is a Java backend under the base package
`com.odrcom.residencia`. Read `pom.xml` for authoritative dependency versions.
The current build targets Java 21, Spring Boot 4.1.1, and Spring AI 2.0.1.
Use the checked-in Maven wrapper (`./mvnw`; `mvnw.cmd` on Windows).

Dependencies include Spring MVC, validation, Spring Data JDBC, Redis,
Flyway, Security, WebSocket, Actuator, Lombok, and Google GenAI integration.
Dependency presence does not mean a feature is implemented: the current HTTP
implementation is authentication, and several other domain types are scaffolding.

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
separable. Do not assume `Ticket` or `Conversation` already implements any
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

- `src/main/java/com/odrcom/residencia/ResidenciaApplication.java`: application entry point.
- `core/domain`: domain models; identifiers generally use `UUID`, and timestamps use `Instant`.
  Identifiers are assigned by the application, so every aggregate carries a
  `@Version` field — Spring Data JDBC has nothing else to tell an insert from an
  update, and without one `save` issues an UPDATE that silently matches no rows.
  Aggregates reference each other by id rather than nesting: Spring Data JDBC
  loads an aggregate whole, so a nested collection of messages or events would
  be read and rewritten in full on every touch.
- `core/service`: business operations and persistence orchestration; use constructor injection.
- `core/port`: repository interfaces, all extending Spring Data `CrudRepository`;
  this is Spring Data JDBC, not JPA. Accounts: `ConsumerRepository`,
  `EmployeeRepository`, `RoleRepository`. Chamados: `TicketRepository`,
  `TicketEventRepository`, `CategoryRepository`, `SectorRepository`,
  `ConversationRepository`, `MessageRepository`, `AttachmentRepository`.
  `StoragePort` is the one non-repository port: where attachment bytes live.
- `adapters/storage`: `StoragePort` implementations, `LocalFileStorage`
  (`local`, the default) and `S3FileStorage` (`s3`, AWS or MinIO).
  `residencia.storage.type` selects one, and an unknown value leaves no bean,
  so startup fails rather than accepting uploads with nowhere to go. Both
  must pass `StoragePortContractTests`.
- `core/exception`: application exceptions such as `NotFoundException`.
- `adapters/web`: REST controllers and centralized exception handling.
- `adapters/web/dto`: Java records for request and response payloads, with
  Jakarta validation annotations on request components.
- `adapters/security`: `AccountPrincipal` is the common interface;
  `ConsumerPrincipal`, `EmployeePrincipal` and `EmployeeOidcUser` implement it,
  all serializable into Redis. `ConsumerDetailsService` backs password login and
  `GovBrOidcUserService` maps a Gov.br login onto a provisioned employee.
  `AccountResponse` maps accounts to safe HTTP responses.
- `config`: Spring configuration, including HTTP security.
- `src/main/resources/application.yaml`: application configuration.
- `src/main/resources/db/migration`: versioned Flyway SQL migrations.
- `src/test/java`: tests mirroring the application package structure.

Keep controllers focused on HTTP handling, services on business operations,
and response mapping in the web adapter. Follow the surrounding formatting
(most application classes use two-space indentation). Existing domain classes
often use Lombok; preserve local conventions and avoid unrelated reformatting.
Do not introduce JPA annotations or another persistence framework incidentally.

## HTTP behavior

See [README.md](README.md) for auth contracts. Requests use `@Valid`; errors use
`ApiError(message, fieldErrors)`. Validation errors are `400`, credential failures
`401`, denied access/CSRF `403`, duplicate accounts and state conflicts `409`,
and missing resources `404` — including resources the caller may not read, so
existence is not disclosed. Uploads add `413` for size and `415` for type.

Authentication uses Spring Security and Spring Session backed by Redis. Use
`spring.session.data.redis.*` properties for Boot 4.1. Session keys use
`residencia:session`, separate from future WebSocket signaling. Security sessions
are unrelated to the domain `Session` model for conversations.

Unauthenticated visitors have no account at all. GET `/api/auth/session`
exposes their state; GET `/api/auth/csrf` creates a session-backed CSRF token on
demand. GET `/api/auth/me` requires login; other routes require authentication
unless explicitly allowlisted. Call submission and tracking are not implemented
yet.

## Account model and authentication

There are three ways in, and none of them can produce staff access:

- **Identified consumer** — POST `/api/auth/register` then `/api/auth/login`
  with email and password (PBKDF2). Public registration creates only consumers.
- **Anonymous consumer** — POST `/api/auth/anonymous` mints a consumer with no
  identity, returns an `AccessKey` **once**, and signs them in. POST
  `/api/auth/key` signs them back in later.
- **Employee** — Gov.br only, through `oauth2Login`. Employees have no
  `password_hash` column to set.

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
there. `GovBrOidcUserService` therefore fails the login unless an `employee` row
already exists, matched on the verified CPF claim — never on email, which is
self-asserted and mutable. The subject is bound to the row on first login.
Authorities always come from the employee's role, never from the provider.

Because staff rows must pre-exist, nothing in the running application can create
the first administrator. `residencia.bootstrap.admin-cpf` provisions one at
startup; it only ever creates, and never raises an existing employee's role.
Without a configured Gov.br client there is no registration repository, so
`oauth2Login` is not installed and staff cannot sign in at all.

Consumers deliberately do not reference the role table. Their capabilities are
`Consumer.PERMISSIONS`, fixed in code, so no administrator edit can widen them.

## Roles and permissions

Roles are rows in `role`, not an enum, so an installation can define the cargos
its own structure needs. Roles describe **staff only**. A role carries a
`permission_mask` of `Permission` bits, an `AccessScope`, an
administrator-editable `name`, and — for the three seeded roles only — an
immutable `RoleCode` (`MEDIATOR`, `MANAGER`, `ADMIN`). Look a seeded role up by
`code`, never by `name`, which admins rename. Installation-defined roles have
`code` NULL. `EMPLOYEE` no longer exists: it merged into `MEDIATOR`.

`Permission` bit positions are persisted, so they are a database contract.
Never renumber a constant and never reuse a retired one; gaps are intentional,
and `PermissionModelTests` pins every bit plus the seeded masks in
`V3__create_role.sql`. A mask fits 64 permissions; past that it needs a
different carrier, not a wider guess.

A permission states the verb and `AccessScope` bounds the object, so neither
alone is the authorization decision. `STAFF_MANAGE` at `SECTOR` manages staff
in the actor's own sector; the same permission at `INSTALLATION` manages
anyone. Route and method security check the verb only — services must still
bound the object by scope, which is not yet implemented anywhere.

Because installation-defined roles have no compile-time name, authorization
rules are written against permissions, not cargos: `/api/admin/**` requires
`PERM_INSTALLATION_CONFIGURE`, not `hasRole("ADMIN")`. `AccountPrincipal`
grants every effective permission as a `PERM_*` authority and a seeded role's
code as `ROLE_*`; do not add route rules that depend on `ROLE_*`.

Editing roles at runtime can lock an installation out of its own admin surface.
Seeded roles are marked `system_role` and must not be deletable, and a service
must refuse any edit leaving no enabled account with `INSTALLATION_CONFIGURE`.
That guard is not implemented yet.

Login explicitly saves the security context, rotates the session ID and CSRF
token, and erases credentials before Redis serialization. Logout is POST and
requires CSRF. Keep CSRF enabled for anonymous writes too. Session cookies are
HttpOnly, SameSite=Lax, Secure by default, with a 30-minute inactivity timeout.
Set `SESSION_COOKIE_SECURE=false` only for local HTTP development. Passwords
are PBKDF2 hashes; return response DTOs, never domain Users or security principals.

## Local setup and commands

Install JDK 21 and provide Docker with Compose for the supplied PostgreSQL and
Redis services. The Maven wrapper needs network access on its first run, and
Maven needs access to uncached dependencies.

```sh
./mvnw --version             # Check the Maven and Java environment
./mvnw compile               # Compile application sources
./mvnw test                  # Run tests
./mvnw -Dtest=ResidenciaApplicationTests test  # Run the existing context test
./mvnw verify               # Run the Maven lifecycle through verification
SESSION_COOKIE_SECURE=false ./mvnw spring-boot:run  # Local HTTP development
```

`compose.yaml` defines PostgreSQL and Redis, plus MinIO behind the `s3`
profile, which the default setup never starts. Spring Boot Docker Compose support
is included for development. S3 tests run only when `TEST_S3_ENDPOINT` is set. Compose declares container ports without fixed
host ports; use `docker compose ps` to discover assigned ports when connecting
manually. Database credentials in Compose are local development values.

The YAML disables the AI chat model with `spring.ai.model.chat: none`.
Enabling it requires appropriate Google GenAI configuration and credentials.
Keep credentials out of source control; use external configuration.

Schema changes belong in new `V<version>__<description>.sql` migrations;
avoid rewriting migrations already applied to shared databases. `V1` is the
retained, unused company table, `V2` created `app_user`, `V3` creates `role` and
seeds the cargos, `V4` splits accounts into `consumer` and `employee` and drops
`app_user`, `V5` creates `sector` and `category` and completes the deferred
`employee.sector_id` foreign key, `V6` creates `ticket` and `ticket_event`, and
`V7` creates `conversation`, `message` and `attachment`. Migrations use
PostgreSQL types including `UUID` and `TIMESTAMPTZ`, and put the rules that must
hold regardless of caller in `CHECK` constraints.
Although H2 is a runtime dependency, do not assume it reproduces PostgreSQL
behavior or can run every migration unchanged.

## Validation and working-tree care

Inspect `git status` before editing and preserve existing user changes,
including untracked files and intentional deletions. Keep changes scoped to
the requested task. Do not edit generated `target/` output or IDE metadata.

For behavior changes, run relevant tests and use `./mvnw test` or
`./mvnw verify` when appropriate. Tests use real PostgreSQL and Redis; see the
README for connection overrides. The `test` profile disables Compose auto-start,
uses PostgreSQL schema `residencia_auth_test` and Redis namespace
`residencia:test:session`. Auth tests clear test accounts; use development
services and do not run concurrent suites against the same test schema/namespace.
They exercise actual Redis serialization using cookies across requests, without
mocked logins. Add focused behavior tests for substantive changes.
For documentation-only edits, review accuracy and whitespace; a full build
is unnecessary. Report checks actually run and distinguish existing blockers
from failures introduced by the change.

## In-progress state observed during initial review

Recheck these observations before relying on them; they describe the working
tree when this guide was created, not permanent architectural requirements.

- The old Company aggregate removal stands: do not reintroduce the stale CRUD
  classes. `V1__create_company.sql` is retained to preserve migration history;
  its table is unused. A single-row installation identity is expected to
  replace it, but nothing models Company, filiais, or installation
  configuration yet.
- The chamado model is domain, migrations and repositories only, apart from
  attachments. There is no service or controller over `Ticket`, `Conversation`,
  `Message`, `Category` or `Sector`, so nothing enforces state transitions or
  ownership there; `TicketStatus` lists the states the diagram draws, not a
  validated machine. Sector request/response DTOs still have no controller.
- Attachments have a service and HTTP contract (see README). Reading follows
  `TicketAccessPolicy`, the only place `AccessScope` is enforced so far: reuse
  it for ticket reads rather than writing a second rule. Services take a
  core `Actor`, which `AccountPrincipal.toActor()` builds. An orphan-object
  sweep, deletion and anonymous access by tracking code do not exist.
- Nothing models the satisfaction survey. Every flow ends `Resolução do caso →
  Pesquisa de satisfação → Caso encerrado`, but the diagram specifies sequence
  only, so any rating scale would be invented. Settle it before modelling it.
- Authentication is an initial email/password implementation. Government login,
  password recovery, privileged account provisioning, account-management session
  revocation, throttling, and ticket-level access rules remain in the backlog.
- Roles are modeled and seeded, but there is no role CRUD surface, no scope
  enforcement in services, and no lockout guard. The `sector` table now exists
  and `employee.sector_id` references it.
- The ticket permissions were renamed `CALL_*` to `TICKET_*`. Only the bit is
  persisted, so the positions are unchanged and `V3__create_role.sql` still
  lists the old names: an applied migration is history and is not edited to
  match.
- Gov.br login is wired and unit-tested through a mocked OIDC user, but has
  never run against the real provider: no client is configured, and the
  confiability level (selo) is not checked.
- An anonymous consumer cannot yet attach contact details to stop being
  anonymous, and there is no key rotation or revocation.
- `AccountPrincipal` is serialized into Redis and its shape changed, so
  deploying this requires flushing the `residencia:session` namespace.
- Other domain classes are incomplete; do not infer implemented workflows
  from their names or the libraries declared in the POM.
