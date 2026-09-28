# ODRCOM Residencia Backend

Java 21 / Spring Boot backend for one company per database, organized by
sectors. `Call.type` is `RECLAMACAO` or `DENUNCIA`. No table carries a
`companyId` and no query filters by tenant. Installation branding, filiais, and
sector management are planned; see [TODO.md](TODO.md) and
[AGENTS.md](AGENTS.md).

## Run locally

Install JDK 21 and Docker with Compose, then run:

```sh
SESSION_COOKIE_SECURE=false ./mvnw spring-boot:run
```

Spring Boot uses `compose.yaml` to start/connect to PostgreSQL and Redis.
The API defaults to port 8080. Compose assigns dynamic host ports; inspect them
with `docker compose port postgres 5432` and `docker compose port redis 6379`.
Google GenAI chat remains disabled.

For an existing database/Redis deployment, disable Compose integration with
`SPRING_DOCKER_COMPOSE_ENABLED=false` and supply `SPRING_DATASOURCE_URL`,
`SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`,
`SPRING_DATA_REDIS_HOST`, and `SPRING_DATA_REDIS_PORT` (plus Redis authentication
and TLS settings where applicable). Flyway applies the schema migrations.
The historical V1 company table is retained but unused. V2 created `app_user`,
V3 creates `role` and seeds the cargos, and V4 replaces `app_user` with
separate `consumer` and `employee` tables. V4 refuses to run on a database that
already holds staff rows: employees are now matched on a CPF `app_user` never
stored, so they must be re-provisioned rather than migrated silently. V5 creates
`sector` and `category`, V6 `ticket` and `ticket_event`, and V7 `conversation`,
`message` and `attachment`.

## Authentication API

Auth uses Spring Security with server-side sessions stored in Redis via
[Spring Session](https://docs.spring.io/spring-boot/reference/web/spring-session.html).
There are no bearer tokens or HTTP Basic login. All request bodies below are JSON.

There are three ways in, and none of them can produce staff access:

- **Identified consumer** — register, then log in with email and password.
- **Anonymous consumer** — mint an account holding no identity at all, and sign
  in with the access key it issues.
- **Employee** — Gov.br only. Employees have no password.

| Method and path | Behavior |
| --- | --- |
| `GET /api/auth/session` | Public. Returns `{"authenticated":false,"account":null}` for a visitor with no session; otherwise includes the current account under `account`. Does not create a session by itself. |
| `GET /api/auth/csrf` | Public. Returns `headerName` and `token`, creating a Redis session and cookie as needed. |
| `POST /api/auth/register` | Public with CSRF. Accepts `name`, `email`, `password`; returns `201` with the account. Creates only a consumer and does not log in automatically. |
| `POST /api/auth/anonymous` | Public with CSRF. Takes no body. Returns `201` with `{"account":…,"accessKey":"…"}`, and signs the new consumer in. The key is shown here **once**. |
| `POST /api/auth/login` | Public with CSRF. Accepts `email`, `password`; returns `200` with the account and rotates the session ID. |
| `POST /api/auth/key` | Public with CSRF. Accepts `key`; signs an anonymous consumer back in and rotates the session ID. |
| `GET /api/auth/me` | Requires authentication; returns the current account. |
| `POST /api/auth/logout` | Requires CSRF; invalidates the Redis session, clears the cookie, and returns `204`. |
| `GET /oauth2/authorization/govbr` | Staff login, and only installed once a Gov.br client is configured. Without a registration the endpoint does not exist and staff cannot sign in at all. |

Registration trims names/emails and normalizes emails to lowercase. Passwords
must be 12–128 characters and are stored as salted PBKDF2 hashes. No password or
hash is returned in responses or retained in the authenticated Redis principal.
Email uniqueness is enforced by PostgreSQL, including concurrent registrations.

### Anonymous consumers and the access key

An anonymous consumer is a real, persisted account whose every identity column
is null; it holds only an access key. The key is presented as
`selector.verifier`. The selector is stored in the clear and indexed, and only
the verifier — 256 bits from a `SecureRandom` — is hashed, with a single
SHA-256 rather than a slow KDF: a stored credential must be both hashed and
findable, and there is no offline guessing attack against a random 256-bit
secret for PBKDF2 to defend against.

Only that hash is persisted, so **a lost key cannot be recovered or reissued**,
and no contact detail exists to reset it through. Say so wherever the key is
displayed. A malformed key, an unknown selector and a wrong verifier are all
reported identically, so nothing reveals which keys exist. Key rotation and
revocation, and attaching contact details to stop being anonymous, are not
implemented yet.

### Staff login through Gov.br

Gov.br authenticates but authorizes nothing: any citizen can hold an account
there. A login therefore fails unless an `employee` row already exists, matched
on the verified CPF claim — never on email, which is self-asserted and mutable.
The Gov.br subject is bound to the row on first login, and authorities always
come from the employee's role, never from the provider.

Because staff rows must pre-exist, nothing in the running application can create
the first administrator. Set `BOOTSTRAP_ADMIN_CPF` (and optionally
`BOOTSTRAP_ADMIN_NAME`) to provision one at startup; it only ever creates, and
never raises an existing employee's role. Gov.br login is wired and unit-tested
through a mocked OIDC user, but has never run against the real provider, and the
confiability level (selo) is not checked.

### Roles and permissions

Roles are rows in `role`, so an installation can define its own cargos, and they
describe **staff only**. Three are seeded with an immutable `code`: `MEDIATOR`
(the common staff member, who works and mediates cases in their sector),
`MANAGER` (Gerente, who supervises one sector and administers staff access in
it), and `ADMIN`. A role's capabilities are a `Permission` bitmask; its `name` is
administrator-editable, so look a seeded role up by `code`. Roles an installation
creates have `code: null`.

Consumers deliberately reference no role. Their capabilities are fixed in code,
so no administrator edit can widen them.

Every account response carries `permissions` and is what clients branch on;
`role` is an object for employees and null for consumers, and a consumer's
`name` and `email` are null while they are anonymous:

```json
{
  "id": "…", "name": "Example Consumer", "email": "consumer@example.com",
  "kind": "CONSUMER", "anonymous": false, "scope": "SELF", "role": null,
  "permissions": ["TICKET_SUBMIT", "TICKET_VIEW_OWN", "TICKET_REPLY", "SURVEY_RESPOND"]
}
```

```json
{
  "id": "…", "name": "Example Mediator", "email": null,
  "kind": "EMPLOYEE", "anonymous": false, "scope": "SECTOR",
  "role": {
    "id": "…", "code": "MEDIATOR", "name": "Mediador", "scope": "SECTOR",
    "permissions": ["TICKET_VIEW_ASSIGNED", "TICKET_RESPOND", "…"]
  },
  "permissions": ["TICKET_VIEW_ASSIGNED", "TICKET_RESPOND", "…"]
}
```

Permissions are listed by name rather than as the stored mask, so no client
depends on bit positions. Those positions are a database contract: they are
never renumbered or reused, and gaps are intentional.

Authorization is written against permissions, not cargos, because an
installation-defined role has no compile-time name: `/api/admin/**` requires
`PERM_INSTALLATION_CONFIGURE`, not a role name. Other routes require
authentication unless explicitly allowlisted. `scope` bounds which records a
permission reaches — `STAFF_MANAGE` at `SECTOR` manages staff in the actor's own
sector, the same permission at `INSTALLATION` manages anyone — but no service
enforces it yet. Role CRUD and administrative endpoints are not implemented, and
neither is the guard that must stop an edit leaving the installation with no
enabled `INSTALLATION_CONFIGURE` holder.

Validation failures return `400`, invalid credentials (including disabled
accounts) `401`, access/CSRF failures `403`, and duplicate registration `409`.
Errors have `message` and `fieldErrors` fields. Auth errors do not redirect to
a login page.

### Browser sequence

1. Fetch `/api/auth/session` to decide whether to show the anonymous or signed-in UI.
2. Fetch `/api/auth/csrf`, retain the returned token, and keep the `SESSION` cookie.
3. Send the token in the returned header (`X-CSRF-TOKEN`) for every POST/PUT/PATCH/DELETE,
   including registration, login, logout, and future anonymous writes. CSRF stays
   enabled for anonymous writes too.
4. After a successful login — by password, access key or anonymous registration —
   fetch `/api/auth/csrf` again: the old token is invalidated.
5. After logout, discard user state and fetch a fresh CSRF token before another write.

For example, after obtaining a CSRF token:

```json
{
  "name": "Example Consumer",
  "email": "consumer@example.com",
  "password": "a-long-example-password"
}
```

Send this body to `/api/auth/register`; then send just `email` and `password`
to `/api/auth/login`. Browser requests must retain cookies (`credentials: "include"`
when needed). The initial setup assumes a same-origin frontend or development
proxy; cross-origin deployments need an explicit origin/CORS and cookie policy.
See Spring Security's [CSRF guidance](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html).

Cookies are HttpOnly, SameSite=Lax, and Secure by default. Use HTTPS for deployed
instances; `SESSION_COOKIE_SECURE=false` is only for local HTTP. Sessions expire
after 30 minutes of inactivity (`spring.session.timeout`). On Boot 4.1, Redis
session configuration uses `spring.session.data.redis.*`; the namespace is
`residencia:session`. Future WebSocket signaling should use separate keys/channels.
Each installation needs its own database and isolated Redis storage/namespace.

An unauthenticated visitor has no account at all and is never assigned a shared
guest identity; holding a session/CSRF cookie grants no access to private data.
That is distinct from an *anonymous consumer*, who does have a persisted account.
Anonymous Call creation and tracking-code authorization are future work; no
general Call routes have been made public.

This slice does not include password recovery/verification, rate limiting, or
live session revocation following account/role changes.
Existing sessions retain the login identity/permission snapshot until logout or
expiry, so editing a role does not affect anyone already logged in;
account-management work must include revocation.

## The chamado

A chamado is a `Ticket`. The user flows name the same object *reclamação* or
*denúncia* when it is filed and *caso* once it is being worked, and never open
one from another, so it is one aggregate and `TicketType` carries the
distinction.

An *atendimento* is not a row. The staff member working a chamado is its
`assigneeId`, so "Meus atendimentos" is a query over assignment, and every
routing, reply and status change is appended to `ticket_event` — the andamento
that "Status/andamento" and "Visualizar andamento" read. Mediation is a phase of
the same ticket rather than its own aggregate, because on this platform the
staff member who works a chamado is the mediator; accepting, refusing, agreeing
and formalising are event kinds, and a refusal stays distinct from a mediation
that ran and reached no agreement.

Every ticket is filed under a `Category`, which is what lets an arriving chamado
be graded and routed: a category names the sector that normally handles its kind
of problem and how urgently it is normally treated. Both are defaults for staff
to apply, not rules that fire on their own.

A conversation is a `Conversation` — the diagram's *conversa*, not the Redis
security session — and a ticket holds at most one per type, `ATTENDANCE` or
`MEDIATION`, so what was said during mediation stays a set of rows rather than a
date range. Messages are their own table, because a thread grows without bound
and Spring Data JDBC loads an aggregate whole.

Attachments are rows carrying filename, content type, size, SHA-256 and a
storage key, and the database enforces that each belongs to exactly one owner:
the ticket, for "Anexar mídia" at intake, or a message, for a file sent in a
reply. Attachments are the one part with a service and HTTP layer; see
[Attachments API](#attachments-api).

Otherwise this is the model, its migrations and its repositories. There is no
service or HTTP layer over tickets, conversations or messages, so nothing
enforces state transitions or ownership there. `TicketStatus` lists the states
the flows draw; it is not a validated machine.

The `tracking_code` issued with every ticket is an **identifier, not a
credential**. It is short enough to read aloud and is stored in the clear, so
holding one must not by itself authorise reading a chamado; what the anonymous
lookup endpoint pairs it with is still to be decided. Nothing models the
satisfaction survey: the flows specify its sequence only, so any rating scale
would be invented.

## Attachments API

One file per request, sent as the multipart part `file`, with the CSRF header.
All routes require a session.

| Method and path | Behavior |
| --- | --- |
| `POST /api/tickets/{ticketId}/attachments` | Files a document with the chamado itself ("Anexar mídia"). Only the consumer who filed it, while it is open. Returns `201`, the metadata and a `Location`. |
| `GET /api/tickets/{ticketId}/attachments` | Files filed with the chamado itself, oldest first. Message files are listed under their message. |
| `POST /api/messages/{messageId}/attachments` | Attaches a file to a message the caller wrote, while its conversation and chamado are open. |
| `GET /api/messages/{messageId}/attachments` | Files sent with one message. |
| `GET /api/attachments/{id}` | Metadata. |
| `GET /api/attachments/{id}/content` | The bytes, always as a download. |

```json
{
  "id": "…", "ticketId": "…", "messageId": null,
  "filename": "fatura.pdf", "contentType": "application/pdf", "sizeBytes": 48213,
  "sha256": "…", "uploadedByKind": "CONSUMER", "uploadedAt": "2026-09-28T17:00:00Z"
}
```

**Who can read.** Whoever may read the chamado may read every file on it, and
anyone else gets `404` as though it did not exist. A consumer reads what they
filed, anonymous or not, because both kinds hold an account. An employee reads
what they are assigned. With `TICKET_VIEW_ALL` they also read whatever their
scope reaches: their own sector at `SECTOR`, everything at `INSTALLATION`.
Filiais are not modelled, so `FILIAL` reaches only the employee's own sector
for now. A chamado still in triage has no sector, so until it is routed only
installation scope reaches it. A tracking code grants nothing: no route takes
one. The anonymous lookup that will is still undecided.

**Who can write.** Only the consumer attaches to the chamado directly. Staff
send files through their own messages. A file attached to a message must be
attached by that message's author. A closed chamado or conversation accepts
nothing (`409`), but its files stay readable.

**What is accepted.** The type is recognised from the file's leading bytes. The
declared content type and the filename extension are ignored. JPEG, PNG, WebP
and PDF are recognised. PDFs must start with `%PDF-` at byte zero. HTML, SVG and
XML are never accepted. The stored and served content type is the recognised
one. The filename is only a label, and it is cleaned before storage:

- path segments, control and bidi-override characters, and characters Windows
  reserves are removed;
- it is cut to 150 characters;
- the extension is made to match the recognised type, so `programa.exe`
  holding a PNG becomes `programa.exe.png`.

Storage keys are `tickets/{ticketId}/{attachmentId}`, built from identifiers
only and never exposed.

**Limits** are defaults, set under `residencia.storage`:

| Setting | Default |
| --- | --- |
| `max-file-size` | 10MB per file |
| `max-files-per-ticket` | 20 files per chamado |
| `max-total-size-per-ticket` | 50MB per chamado |
| `allowed-types` | all four recognised types |

The per-chamado totals count files filed at intake and files sent in every
conversation on the chamado. They are checked under a row lock on the chamado,
so concurrent uploads cannot overshoot them. `spring.servlet.multipart` must
stay at or above `max-file-size`. Listing a type the application cannot
recognise stops startup.

**Downloads** carry `Content-Disposition: attachment`,
`Content-Security-Policy: default-src 'none'; sandbox`,
`X-Content-Type-Options: nosniff` and `Cache-Control: no-store, private`. A
stored file is saved, never rendered in the application's origin. A frontend
that previews images should fetch the bytes and display them from a blob URL.

**Errors:**

| Status | When |
| --- | --- |
| `400` | Empty file or missing `file` part |
| `403` | Readable, but not the caller's to attach to |
| `404` | Missing, or not readable by the caller |
| `409` | Closed chamado or conversation, or a per-chamado limit reached |
| `413` | File too large |
| `415` | Type not accepted |
| `500` | Storage failure; the message never names a path |

**Storage.** `residencia.storage.type` (`STORAGE_TYPE`) selects where bytes
go. An unknown value stops startup.

- `local` (default) writes under `residencia.storage.local.root`
  (`STORAGE_LOCAL_ROOT`, default `data/attachments`, git-ignored). Each file is
  written to a temporary file and moved into place, so it is never visible
  half-written.
- `s3` stores objects in one private bucket on AWS S3 or any S3-compatible
  store such as MinIO. Uploads are spooled to a temporary file first, so the SDK
  can retry them. They are sent with `If-None-Match: *`, so an existing object
  is never replaced. Startup fails if the bucket is missing or unreachable.
  Reads always go through the application, which applies the access rules and
  download headers; no presigned URL is handed out.

| `residencia.storage.s3.*` | Meaning |
| --- | --- |
| `bucket` | Required. One per installation; it must already exist. |
| `region` | Default `us-east-1`. |
| `endpoint` | Blank for AWS; the store's URL for MinIO. |
| `path-style-access` | `true` for MinIO. |
| `access-key`, `secret-key` | Both or neither. Leave blank on AWS to use the default credential chain (environment, profile, instance or container role). |

From the environment, drop the dashes: `RESIDENCIA_STORAGE_S3_BUCKET`,
`RESIDENCIA_STORAGE_S3_PATHSTYLEACCESS`, `RESIDENCIA_STORAGE_S3_ACCESSKEY`.
Keep keys out of source control.

Bytes are stored before the row is inserted and outside the transaction. If the
insert fails, the stored object is deleted. A crash in between leaves an
unreachable object for a future sweep. There is no way to delete an attachment.

To run against MinIO locally:

```sh
docker compose --profile s3 up -d minio
docker compose port minio 9000   # e.g. 0.0.0.0:32770
docker compose exec minio mc alias set local http://localhost:9000 residencia residencia-secret
docker compose exec minio mc mb local/residencia-attachments
SESSION_COOKIE_SECURE=false STORAGE_TYPE=s3 \
RESIDENCIA_STORAGE_S3_BUCKET=residencia-attachments \
RESIDENCIA_STORAGE_S3_ENDPOINT=http://localhost:32770 \
RESIDENCIA_STORAGE_S3_PATHSTYLEACCESS=true \
RESIDENCIA_STORAGE_S3_ACCESSKEY=residencia \
RESIDENCIA_STORAGE_S3_SECRETKEY=residencia-secret ./mvnw spring-boot:run
```

MinIO no longer publishes community images to Docker Hub or Quay, so Compose
uses Chainguard's build of it. Its data lives in the container and is lost when
the container is removed.

## Tests

Tests use actual PostgreSQL migrations and Redis sessions. Start the supplied
services and inspect their dynamically allocated ports:

```sh
docker compose up -d postgres redis
docker compose port postgres 5432
docker compose port redis 6379
```

Set the reported ports when running tests, for example:

```sh
TEST_DATABASE_URL=jdbc:postgresql://localhost:32769/mydatabase \
TEST_REDIS_PORT=32768 ./mvnw verify
```

The S3 adapter's tests run only when `TEST_S3_ENDPOINT` is set, so the suite
does not require MinIO. Start it with `docker compose --profile s3 up -d minio`
and add, for example, `TEST_S3_ENDPOINT=http://localhost:32770`. The test
bucket (`TEST_S3_BUCKET`, default `residencia-test-attachments`) is created if
missing. `TEST_S3_ACCESS_KEY` and `TEST_S3_SECRET_KEY` default to the Compose
credentials. Both storage adapters pass the same contract test, so run the S3
tests before changing either one.

Optional overrides: `TEST_DATABASE_USERNAME`, `TEST_DATABASE_PASSWORD`,
`TEST_REDIS_HOST`. Defaults are `myuser`, `secret`, and `localhost`. Without port
overrides the test profile uses 5432/6379. The test profile disables Compose
auto-start and uses schema `residencia_auth_test` and Redis namespace
`residencia:test:session`. Tests clear accounts in that schema; use development
services and run one suite at a time per test schema/namespace.

Coverage includes unauthenticated boundaries, CSRF, registration validation and
uniqueness races, credential failures, disabled-account login, Redis session
serialization/rotation/expiry/logout, and permission-based admin route
authorization. It also covers anonymous access-key issuance and reuse, a Gov.br
login reaching only a provisioned employee, and the pinned `Permission` bit
positions and seeded role masks.

The serialized principal changed with the account split, and the ticket
permissions were renamed from `CALL_*` to `TICKET_*` with their bit positions
unchanged, so deploying this requires flushing the `residencia:session`
namespace.
