# ODRCOM Residencia Backend

Java 21 / Spring Boot backend for one company per deployment, organized by
sectors. `Call.type` is `RECLAMACAO` or `DENUNCIA`. There is no Company entity
or tenant membership. Installation branding and sector management are planned;
see [TODO.md](TODO.md) and [AGENTS.md](AGENTS.md).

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
The historical V1 company table is retained but unused; V2 creates `app_user`.

## Authentication API

Auth uses Spring Security with server-side sessions stored in Redis via
[Spring Session](https://docs.spring.io/spring-boot/reference/web/spring-session.html).
There are no bearer tokens or HTTP Basic login. All request bodies below are JSON.

| Method and path | Behavior |
| --- | --- |
| `GET /api/auth/session` | Public. Returns `{"authenticated":false,"user":null}` for an anonymous visitor; otherwise includes the current user. Does not create a session by itself. |
| `GET /api/auth/csrf` | Public. Returns `headerName` and `token`, creating an anonymous Redis session and cookie as needed. |
| `POST /api/auth/register` | Public with CSRF. Accepts `name`, `email`, `password`; returns `201` with user details. Creates only a CONSUMER and does not log in automatically. |
| `POST /api/auth/login` | Public with CSRF. Accepts `email`, `password`; returns `200` with user details and rotates the session ID. |
| `GET /api/auth/me` | Requires authentication; returns `id`, `name`, `email`, `role`. |
| `POST /api/auth/logout` | Requires CSRF; invalidates the Redis session, clears the cookie, and returns `204`. |

Registration trims names/emails and normalizes emails to lowercase. Passwords
must be 12–128 characters and are stored as salted PBKDF2 hashes. No password or
hash is returned in responses or retained in the authenticated Redis principal.
Email uniqueness is enforced by PostgreSQL, including concurrent registrations.

Roles are `CONSUMER`, `EMPLOYEE`, `MEDIATOR`, and `ADMIN`. Public signup cannot
assign privileged roles. `/api/admin/**` requires ADMIN; other routes require
authentication unless explicitly allowlisted. Privileged account provisioning
and administrative endpoints are not implemented yet. No default admin exists.

Validation failures return `400`, invalid credentials (including disabled
accounts) `401`, access/CSRF failures `403`, and duplicate registration `409`.
Errors have `message` and `fieldErrors` fields. Auth errors do not redirect to
a login page.

### Browser sequence

1. Fetch `/api/auth/session` to decide whether to show the anonymous or signed-in UI.
2. Fetch `/api/auth/csrf`, retain the returned token, and keep the `SESSION` cookie.
3. Send the token in the returned header (`X-CSRF-TOKEN`) for every POST/PUT/PATCH/DELETE,
   including registration, login, logout, and future anonymous writes.
4. After a successful login, fetch `/api/auth/csrf` again: the old token is invalidated.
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

An anonymous visitor has no persisted User and is never assigned a shared guest
identity. Having an anonymous session/CSRF cookie does not grant access to private
data. Anonymous Call creation and tracking-code authorization are future work;
no general Call routes have been made public.

The initial slice does not include government login, recovery/verification,
rate limiting, or live session revocation following account/role changes.
Existing sessions retain the login identity/role snapshot until logout or expiry;
account-management work must include revocation.

## Conversations API

A conversation is a message thread owned by the account that opened it. It is
**not linked to a `Call` yet**: the fields of a chamado and the relationship
between `caso`, `atendimento` and a conversation are still open decisions
(see Q01 in [TRELLO_QUESTIONS.md](TRELLO_QUESTIONS.md)). A later migration adds
`call_id` once that is settled.

Every route requires authentication, and every write requires the CSRF token
described above. All request bodies are JSON.

| Method and path | Behavior |
| --- | --- |
| `POST /api/conversations` | Accepts `subject`; opens a thread owned by the caller and returns `201`. |
| `GET /api/conversations` | Returns the caller's own conversations, most recently active first. |
| `GET /api/conversations/{id}` | Returns the conversation with its messages in chronological order. |
| `PUT /api/conversations/{id}` | Accepts `subject`; renames the conversation. |
| `DELETE /api/conversations/{id}` | Deletes the conversation and its messages; returns `204`. |
| `GET /api/conversations/{id}/messages` | Returns the thread's messages in chronological order. |
| `POST /api/conversations/{id}/messages` | Accepts `content`; appends a message authored by the caller and returns `201`. |

`subject` is 1–160 characters and `content` is 1–4000; both are trimmed, and
blank values fail validation. Posting a message also updates the conversation's
`updatedAt`, which is what `GET /api/conversations` orders by.

Access is limited to the owning account and to `ADMIN`. Any other authenticated
user receives `403`, and `GET /api/conversations` only ever lists the caller's
own threads. Per-sector and per-case participants are not implemented: employees
and mediators currently have no access to another account's conversation. A
missing or unknown id returns `404`.

This slice is HTTP only. Real-time delivery over the declared WebSocket
dependency, attachments, and editing or deleting individual messages are not
implemented; attachment storage and the chat transport are open decisions
(Q08 and Q09).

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

Optional overrides: `TEST_DATABASE_USERNAME`, `TEST_DATABASE_PASSWORD`,
`TEST_REDIS_HOST`. Defaults are `myuser`, `secret`, and `localhost`. Without port
overrides the test profile uses 5432/6379. The test profile disables Compose
auto-start and uses schema `residencia_auth_test` and Redis namespace
`residencia:test:session`. Tests clear accounts in that schema; use development
services and run one suite at a time per test schema/namespace.

Coverage includes anonymous boundaries, CSRF, registration validation and
uniqueness races, credential failures, disabled-account login, Redis session
serialization/rotation/expiry/logout, and administrator route authorization.
