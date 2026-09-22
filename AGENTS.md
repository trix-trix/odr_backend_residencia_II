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

**Confirmed product model:** each deployment serves one company. There is no
Company aggregate, tenant membership, or `companyId`; sectors belong to the
installation. Administrators will manage installation branding (logo, UI colors,
etc.). This clarification supersedes the diagram's centralized company
registration/management flow. “Empresa” describes internal operations, not a
separate tenant or authentication role.

| Actor in the diagram | Intended capabilities |
| --- | --- |
| Consumidor não logado | Submit a complaint with category, details, and media; receive a tracking code; consult progress and reply; proceed through resolution, satisfaction survey, and closure. |
| Consumidor logado | Login with email or “gov”; submit and follow personal complaints; converse/respond; use negotiation, mediation, or another resolution path; complete a satisfaction survey. An annotation proposes optional AI suggestions with moderation and an opt-out. |
| Empresa | Analyze complaints, assign priority (annotation), route to a responsible sector, and respond; refer to mediation or negotiate. Separately handle denúncias and record results; view and export filtered reports. |
| Funcionário | Access assigned attendances and conversations, respond, update cases, refer to mediation or negotiate, and follow resolution through survey and closure. |
| Mediador | Review mediation cases, accept or record refusal, exchange messages, manage ongoing mediations, record agreement or absence of agreement, formalize results, and close mediation. |
| Administrador | Manage users, access, permissions, filtered cases and reports, categories, service flows, notifications, installation settings, and branding. Company registration in the diagram is superseded. |

Complaints (`reclamações`) and reports of misconduct (`denúncias`) are values
of `CallType` (`RECLAMACAO`, `DENUNCIA`), assigned through `Call.type`; they are
not separate aggregate types. The mapping of service attendances (`atendimentos`),
cases, and mediation remains to be settled. `Conversation` persists message threads
but is not attached to a `Call`. Do not assume `Call` already
implements any complete flow. The diagram's “gov” login does not specify an
identity provider or protocol. Sticky notes are proposed additions or questions;
preserve that distinction in planning. Screen lists describe frontend needs;
this repository should implement their backend contracts.

When implementing a flow, account for its actor, access scope, state transitions,
persistence, and failure paths. Anonymous tracking does not imply public access
to all cases. Only explicitly allowlisted auth/health endpoints are public;
future anonymous Call endpoints must enforce tracking-code access.
Mark TODO items complete only after their
behavior is implemented and verified; record unresolved product decisions rather
than silently inventing rules. Backlog order is proposed, not an agreed release scope.

## Code layout and conventions

- `src/main/java/com/odrcom/residencia/ResidenciaApplication.java`: application entry point.
- `core/domain`: domain models; identifiers generally use `UUID`, and timestamps use `Instant`.
- `core/service`: business operations and persistence orchestration; use constructor injection.
- `core/port`: repository interfaces. `UserRepository`, `ConversationRepository`
  and `MessageRepository` extend Spring Data `CrudRepository`; this is Spring
  Data JDBC, not JPA. Services receive the actor as an id and a `UserRole` so
  that `core` does not depend on the web or security adapters.
- `core/exception`: application exceptions such as `NotFoundException`.
- `adapters/web`: REST controllers and centralized exception handling.
- `adapters/web/dto`: Java records for request and response payloads, with
  Jakarta validation annotations on request components.
- `adapters/security`: database-backed user details, serializable account principal,
  and JSON security errors. `UserResponse` maps accounts to safe HTTP responses.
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
`401`, denied access/CSRF `403`, duplicate accounts `409`, and missing resources `404`.

Authentication uses Spring Security and Spring Session backed by Redis. Use
`spring.session.data.redis.*` properties for Boot 4.1. Session keys use
`residencia:session`, separate from future WebSocket signaling. The domain model
for message threads is `Conversation`, renamed from `Session` so that only Spring
Session's sessions are called sessions.

Anonymous visitors have no database User or shared guest account. GET
`/api/auth/session` exposes their unauthenticated state; GET `/api/auth/csrf`
creates a session-backed CSRF token on demand. Public registration creates only
`CONSUMER` accounts. Other roles are `EMPLOYEE`, `MEDIATOR`, and `ADMIN`.
GET `/api/auth/me` requires login; `/api/admin/**` requires `ADMIN`; other routes
require authentication unless explicitly allowlisted. Anonymous Call submission
and tracking are not implemented yet.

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

`compose.yaml` defines PostgreSQL and Redis. Spring Boot Docker Compose support
is included for development. Compose declares container ports without fixed
host ports; use `docker compose ps` to discover assigned ports when connecting
manually. Database credentials in Compose are local development values.

The YAML disables the AI chat model with `spring.ai.model.chat: none`.
Enabling it requires appropriate Google GenAI configuration and credentials.
Keep credentials out of source control; use external configuration.

Schema changes belong in new `V<version>__<description>.sql` migrations;
avoid rewriting migrations already applied to shared databases. The current
`V1__create_company.sql` uses PostgreSQL types including `UUID` and `TIMESTAMPTZ`.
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

- Company removal is intentional. Stale company CRUD classes have been removed;
  do not reintroduce them. `V1__create_company.sql` is retained to preserve
  migration history; its table is unused. `V2` adds `app_user` and `V3` adds
  `conversation` and `conversation_message`.
- Conversations are implemented as a standalone CRUD: a thread has an owner, a
  subject and messages, but no `call_id`, because the Call model is undecided
  (Q01). Access is owner-or-ADMIN only; employees, mediators and sector
  participants have none, and the WebSocket transport and attachments are absent.
- Sector request/response DTOs exist, but there is no sector controller,
  service, repository, or migration. DTOs no longer reference a company.
- Authentication is an initial email/password implementation. Government login,
  password recovery, privileged account provisioning, account-management session
  revocation, throttling, and Call-level access rules remain in the backlog.
- Other domain classes are incomplete; do not infer implemented workflows
  from their names or the libraries declared in the POM.
