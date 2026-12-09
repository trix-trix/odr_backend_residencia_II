# ODRCOM Residencia

Backend for a hosted, self-service product: many companies share one database,
each organized by sectors. A chamado is a `Ticket` whose `type` is `RECLAMACAO`
or `DENUNCIA`. Every company-owned table carries a `company_id`, and PostgreSQL
row-level security confines each request to its own company's rows; see
[Companies](#companies). Filiais are planned; see [TODO.md](TODO.md) and
[AGENTS.md](AGENTS.md).

## Repository layout

A [pnpm](https://pnpm.io) workspace driven by [Turborepo](https://turborepo.com):

| Path | What it is |
| --- | --- |
| `apps/api` | The HTTP API: [Fastify](https://fastify.dev), [Drizzle](https://orm.drizzle.team) over PostgreSQL, sessions in Redis. |
| `apps/web` | The React frontend: React 19, Vite, Tailwind 4, TanStack Router/Query/Form, shadcn/Base UI; see [apps/web/AGENTS.md](apps/web/AGENTS.md). |
| `packages/contracts` | [Zod](https://zod.dev) schemas for every request and response, shared by the API and its clients. |
| `packages/tsconfig` | The TypeScript settings every package extends. |

Imports are written without file extensions (TypeScript's `bundler`
resolution). `tsc` only type-checks; [tsdown](https://tsdown.dev) builds each
package, and tsx, Vitest and drizzle-kit resolve the paths in development.

Inside `apps/api/src`, code is grouped by feature rather than by layer:

| Path | What it holds |
| --- | --- |
| `app.ts`, `main.ts`, `config.ts` | Wiring, startup, and every environment variable. |
| `db/` | The Drizzle schema, client and migration runner. |
| `plugins/` | Cross-cutting Fastify plugins: database and Redis decorators, sessions and CSRF, the auth guard, errors, rate limiting, storage. |
| `modules/<feature>/` | Routes and plain functions for one feature: `auth`, `companies`, `permissions`, `tickets`, `conversations`, `categories`, `sectors`, `employees`, `roles`, `notifications`, `surveys`, `analytics`, `attachments`, `mediation`. |
| `lib/redis/` | Redis queue, topic and cache. The queue drains notification e-mails; the cache backs the category list. |
| `storage/` | The local and S3-compatible stores behind one small interface. |

The API validates requests and serializes responses with the schemas in
`@residencia/contracts`, so a client importing them gets exactly the shapes the
server enforces. Response schemas also strip any field they do not declare, so
a column such as `password_hash` cannot leak by being added to a row.

This replaced a Java/Spring Boot implementation, removed after the port; it
remains in the git history before the TypeScript port commits.

## Run locally

Install Node 24 (see `.nvmrc`), pnpm 10 (`corepack enable` provides it) and
Docker with Compose, then:

```sh
pnpm install
docker compose up -d postgres redis
pnpm compose:env      # writes apps/api/.env from the ports Compose assigned
pnpm dev              # builds the contracts and runs the API and web app with reload
```

The API listens on port 8080. Compose publishes PostgreSQL and Redis on
whatever host ports are free, so `pnpm compose:env` asks Compose where they
landed, creates the `residencia` and `residencia_test` databases if they are
missing, and writes the URLs plus a generated `SESSION_SECRET` to
`apps/api/.env`. Rerun it if the containers are recreated. It keeps an existing
secret and preserves user-configured optional variables (`AI_*`, `MAIL_*`, `GOVBR_*`, etc.), so rerunning does not sign anyone out or
wipe local settings. The file also sets `SESSION_COOKIE_SECURE=false`, which is
only for local HTTP.

The API applies pending migrations at startup (`DATABASE_MIGRATE_ON_START`,
default `true`). `pnpm --filter @residencia/api db:migrate` applies them
without starting the server.

### Demo data and signing in as staff

Staff sign in with their CPF and a password. Create the demo company and its
staff:

```sh
pnpm --filter @residencia/api seed:demo
```

The seed is idempotent. It makes sure the company `demo-residencia` exists
(created through the same function as signup), with two sectors (Atendimento,
Financeiro), five categories and four employees: an administrator, a manager
and two mediators, with fixed, obviously fake CPFs. Right after the base seed,
it also populates a presentation showcase (`seedDemoShowcase`): company
branding, an identified demo consumer (`consumidor@demo.residencia.test` /
`SenhaDemo123!`), an anonymous demo consumer, and eight deterministic chamados
(`DEMO-0001`–`DEMO-0008`) spanning every lifecycle status, both `RECLAMACAO` and
`DENUNCIA`, conversations, active and formalised mediations/agreements,
notifications, and answered/pending satisfaction surveys. Running it again, or
against a `demo-residencia` created by hand, only adds what is missing and never
changes or duplicates an existing row. It prints the staff table and demo
consumer credentials at the end. Every demo employee's password is
`SenhaDemo123!` (`DEMO_STAFF_PASSWORD`); the seed also sets it on demo staff
created before staff had passwords, and never replaces one already set. Open
`/e/demo-residencia/entrar` to sign in as the demo consumer, or
`/e/demo-residencia/funcionarios` to sign in as staff with a printed CPF and
that password. It refuses to run when `NODE_ENV` is `production`.

Every variable the API reads is listed with its default in
[`apps/api/.env.example`](apps/api/.env.example). Configuration is checked at
startup and the API refuses to start with every problem listed: a missing
`SESSION_SECRET`, an unknown `STORAGE_TYPE`, an attachment type it cannot
recognise.

| Command (from the root) | What it does |
| --- | --- |
| `pnpm dev` | Watch mode for the contracts and the API. |
| `pnpm build` | Builds every package to `dist/` with tsdown; the API becomes a bundle. Run it with `pnpm --filter @residencia/api start`, and apply migrations without starting it with `node dist/migrate.js`. |
| `pnpm test` | Unit and integration tests; see [Tests](#tests). |
| `pnpm typecheck` | `tsc` everywhere; it only checks, and never emits. |
| `pnpm lint` | ESLint with `typescript-eslint`'s strict type-checked rules. |
| `pnpm format` / `pnpm format:check` | Prettier. |

## Database and migrations

`apps/api/src/db/schema.ts` is the single source of the schema. Migrations are
generated from it:

```sh
pnpm --filter @residencia/api db:generate --name <what-changed>
pnpm --filter @residencia/api db:check      # schema and migrations agree
```

Rules that must hold whoever writes a row are `CHECK` constraints declared next
to their columns, and `drizzle-kit` generates and diffs them like any other
change. Allowed-value lists (`ticket.status`, `role.scope`, …) are built from
the enums in `@residencia/contracts`, so adding a value there produces the
migration that widens the constraint.

The first migration is a baseline equal to the schema the Java build's Flyway
V1–V7 produced, without V1's unused `company` table. The second seeded the three
staff roles (they are per company now, created at signup). `0003_multi_company`
adds the `company` table and a `company_id` to every company-owned table, and
`0004_company_row_level_security` creates the `residencia_app` role, its grants
and the row-level security policies; the latter is custom SQL because
drizzle-kit does not model roles or policies. A database that already held
rows gets a `default` company that owns them, with placeholder legal data
(`cpf_cnpj` all zeros) to correct and `default` as the `X-Company` slug; one
holding only the seeded roles gets none and the global roles are removed. A
Flyway-created database cannot be carried over in place; local databases start
fresh as `residencia` and `residencia_test`.

Drizzle was chosen over Prisma after trialling Prisma 8's release candidate,
which can declare `CHECK` constraints but rejected every hand-written one as a
failed migration. See [TODO.md](TODO.md).

## Companies

Many companies share one database and one deployment. Self-service signup
creates them; there is no operator step.

**Naming the company.** Every request except a few names its company in the
`X-Company: <slug>` header (`COMPANY_HEADER_NAME` in `@residencia/contracts`).
The slug is 3–40 lowercase letters, digits and inner hyphens. A missing,
malformed, unknown or disabled slug is `404` with `Company not found`, the same
for every path. The check runs first, then CSRF (`403`), then authentication
(`401`), then permission (`403`), so a visitor who names a real company still
gets `401` rather than learning which paths exist. These need no company:
`GET /health`, `GET /api/auth/csrf`, `POST /api/auth/logout`,
`POST /api/companies`, the Gov.br start and callback, and the storage URLs
(their signature is the authorization).

**One browser, one company at a time.** A session belongs to the company it was
issued for. Presented under another company's header it counts as signed out,
and signing in to a second company replaces the first session (there is one
`SESSION` cookie). The frontend must send the header on every call and treat a
`404 Company not found` as a wrong or disabled address.

**Signup.** `POST /api/companies` is public, needs a CSRF token like every
unsafe request, and is limited per IP (`COMPANY_SIGNUP_RATE_LIMIT`, 3 a minute).
Body:

```json
{
  "slug": "acme", "legalName": "Acme Comércio Ltda", "tradeName": "Acme",
  "cpfCnpj": "11.222.333/0001-81",
  "admin": { "name": "Ana Admin", "cpf": "529.982.247-25" }
}
```

In one transaction it creates the company, its three seeded roles (`MEDIATOR`,
`MANAGER`, `ADMIN`, from `SEEDED_ROLES`) and the administrator as an `ADMIN`
employee. Documents are check-digit validated and stored as digits. Returns
`201` with the company (`id`, `slug`, `legalName`, `tradeName`, `cpfCnpj`,
`enabled`, `createdAt`), `400` for invalid fields (including reserved slugs such
as `admin` and `www`) and `409` when the slug is taken. `admin.password` (12–128
characters) becomes the administrator's password, who then signs in at
`POST /api/auth/staff-login` with their CPF. The CPF/CNPJ is deliberately not
unique: see TODO.md.

**Isolation.** Every table but `company` has a `company_id`, and references are
composite — `(company_id, x_id)` to the parent's `(company_id, id)` — so no row
can point into another company even for a writer that bypasses row-level
security. Uniqueness is per company (emails, CPFs, names, role codes), so one
person can be staff in two companies; random values (access-key selector,
tracking code, storage key) stay globally unique. Row-level security is
enabled on every company-owned table with one policy, for the `residencia_app`
role, comparing `company_id` with the `app.company_id` setting. The connecting
user owns the tables and bypasses RLS (it is a superuser in Compose), so
request-path code runs in `withCompany(db, companyId, fn)`
(`apps/api/src/db/index.ts`): a transaction that does `SET LOCAL ROLE
residencia_app` and sets `app.company_id`. Signup, company lookup, migrations
and attachment maintenance run outside it, as the owner, across companies. The
migration creates `residencia_app` (`NOLOGIN`), which needs `CREATEROLE` or a
superuser, and grants it to the migrating user.

## Authentication API

Server-side sessions in Redis, carried by the `SESSION` cookie. There are no
bearer tokens. All request bodies below are JSON. Unless noted, every route
below needs the `X-Company` header (see [Companies](#companies)), and accounts,
emails and access keys exist within one company.

There are three ways in, and none of them can produce staff access:

- **Identified consumer** — register, then log in with email and password.
- **Anonymous consumer** — mint an account holding no identity at all, and sign
  in with the access key it issues.
- **Employee** — CPF and password, within the request's company. There is no
  public staff sign-up: company signup sets the first administrator's password
  and administrators set everyone else's. Gov.br is an optional extra way in
  when a client is configured.

| Method and path | Behavior |
| --- | --- |
| `GET /api/auth/session` | Public. Returns `{"authenticated":false,"account":null,"company":{"slug":"…","name":"…"},"staffSignIn":"NONE"}` for a visitor with no session; otherwise includes the current account under `account`. `company.name` is the company's trade name (never the legal name or CPF/CNPJ). `staffSignIn` is `GOVBR` when a Gov.br client is configured, else `NONE`; it names the staff sign-in offered beside the CPF and password form. Does not create a session by itself. |
| `GET /api/auth/csrf` | Public, no company needed. Returns `headerName` and `token`, creating a Redis session and cookie as needed. |
| `POST /api/auth/register` | Public with CSRF. Accepts `name`, `email`, `password`; returns `201` with the account. Creates only a consumer and does not log in automatically. |
| `POST /api/auth/anonymous` | Public with CSRF. Takes no body. Returns `201` with `{"account":…,"accessKey":"…"}`, and signs the new consumer in. The key is shown here **once**. |
| `POST /api/auth/login` | Public with CSRF. Accepts `email`, `password`; returns `200` with the account and rotates the session ID. |
| `POST /api/auth/key` | Public with CSRF. Accepts `key`; signs an anonymous consumer back in and rotates the session ID. |
| `POST /api/auth/password-reset/request` | Public with CSRF. Accepts `email`; always `204`, whether or not an identified, enabled consumer of the company holds it. When one does, e-mails a link to `<PUBLIC_WEB_URL>/e/<slug>/redefinir-senha#token=…` valid for 30 minutes, replacing any earlier link. The token sits in the fragment so it never reaches a server log or `Referer`. |
| `POST /api/auth/password-reset/confirm` | Public with CSRF. Accepts `token` and `password` (12–128 characters); `204` sets the password, uses the token up and ends every session of the account (on its next request). An unknown, used, replaced, expired or other company's token is the same `400`. Does not sign in. |
| `POST /api/auth/staff-login` | Public with CSRF, throttled per IP in the same bucket as `/api/auth/login`. Accepts `cpf` (valid check digits; formatting is ignored) and `password`. Signs in the enabled employee of the request's company with that CPF, with their role's permissions, rotates the session ID and returns the account. An unknown CPF (which still costs a hash), a wrong password, an employee with no password, a disabled one and another company's all answer the same `401`. |
| `POST /api/auth/password` | Requires authentication and CSRF, throttled like login. Accepts `currentPassword` and `newPassword` (12–128 characters) for an identified consumer or an employee; `204`. A wrong current password is `400`, an account with no password (anonymous) `409`. Raises the account's `session_generation`, ending its other sessions, and re-issues the caller's. |
| `GET /api/auth/me` | Requires authentication; returns the current account. |
| `POST /api/auth/logout` | Requires CSRF, no company needed; ends the Redis session, clears the cookie, and returns `204`. |
| `GET /oauth2/authorization/govbr?company=<slug>` | Staff login, installed only once a Gov.br client is configured. Without one the endpoint does not exist and staff use their password. A browser navigation cannot carry `X-Company`, so the company rides in the query: `400` without a valid one, `404` for an unknown or disabled one. |
| `POST /api/companies` | Company signup; see [Companies](#companies). |
| `GET /health` | Public, no company needed. `{"status":"UP"}` when PostgreSQL and Redis answer, `503` otherwise. Replaces Spring's `/actuator/health`. |

Registration trims names and emails and lowercases emails; an email is unique
within a company, not across them. Passwords must be
12–128 characters and are stored as Argon2id hashes in the standard PHC
format (`$argon2id$v=19$m=19456,t=2,p=1$…`: OWASP's minimum cost, recorded in
each hash so it can be raised later), using Node's built-in `crypto.argon2`
with no native dependency. An unknown
email costs the same work as a wrong password. No password or hash is returned
in responses or kept in the Redis session. Email uniqueness is enforced by
PostgreSQL, including concurrent registrations.

### Anonymous consumers and the access code

An anonymous consumer is a real, persisted account whose every identity column
is null. An anonymous consumer may file **at most one chamado** (`409` on a
second submission, enforced per consumer with a transaction advisory lock;
`Idempotency-Key` retries still replay `201`). At the end of filing that
chamado, the consumer's login credential (`key_selector` and
`key_verifier_hash`) is bound in the same transaction to that ticket's
`XXXX-XXXX-XXXX` tracking code (shown once; lowercase, spaces and missing
hyphens are normalized on login and lookup).

Neither `key_selector` nor `key_verifier_hash` stores the code in the clear:
both are SHA-256 digests under distinct domain prefixes, keeping indexed lookup
O(1) without persisting the code as an account secret. `POST /api/auth/key` is
protected by per-IP rate limiting, and **a lost code cannot be recovered or
reissued** because no contact detail exists to reset it through. A malformed
code, an unknown selector and a wrong verifier are all reported identically,
so nothing reveals which accounts exist. Key rotation and revocation, and
attaching contact details to stop being anonymous, are not implemented yet.

### Optional staff login through Gov.br

Gov.br authenticates but authorizes nothing: any citizen can hold an account
there. A login therefore fails unless an `employee` row already exists, matched
on the verified CPF claim — never on email, which is self-asserted and mutable.
The Gov.br subject is bound to the row on first login, and authorities always
come from the employee's role, never from the provider.

The login begins at `GET /oauth2/authorization/govbr?company=<slug>`, which
remembers the company in the session while the browser visits Gov.br. The
callback looks the employee up inside that company only, so one person who is
staff in two companies signs in to whichever began the flow, and signs in with
that company in the session.

The flow is OpenID Connect authorization code with PKCE, state and nonce. Set
`GOVBR_CLIENT_ID`, `GOVBR_CLIENT_SECRET` and `GOVBR_REDIRECT_URI` (use
`https://sso.staging.acesso.gov.br` as `GOVBR_ISSUER` while testing). The
callback is `GET /login/oauth2/code/govbr`, Spring Security's default, so a
client already registered with Gov.br keeps its redirect URI. A successful
login redirects to `<GOVBR_POST_LOGIN_REDIRECT>/e/<slug>/`, the frontend's
base URL plus the base path of the company the login began for; a refused one
answers `401` with an `ApiError`.

Because staff rows must pre-exist, a company's first administrator comes from
its signup; administrators create the rest. Gov.br login has never run against
the real provider, cannot for this project (Login Único is for public bodies),
and does not check the confiability level (selo). Staff use their password.

### Roles and permissions

Roles are rows in `role`, per company, so a company can define its own cargos,
and they describe **staff only**. Three are created with every company, each
with an immutable `code`: `MEDIATOR`
(the common staff member, who works and mediates cases in their sector),
`MANAGER` (Gerente, who supervises one sector and administers staff access in
it), and `ADMIN`. A role's capabilities are a `Permission` bitmask; its `name` is
administrator-editable, so look a seeded role up by `code`. Roles an installation
creates have `code: null`.

Consumers deliberately reference no role. Their capabilities are fixed in code,
so no administrator edit can widen them.

Every account response carries `permissions` and is what clients branch on;
`role` is an object for employees and null for consumers, and a consumer's
`name` and `email` are null while they are anonymous. `sectorId` is an employee's
sector, null for one without a sector and for consumers:

```json
{
  "id": "…", "name": "Example Consumer", "email": "consumer@example.com",
  "kind": "CONSUMER", "anonymous": false, "scope": "SELF", "sectorId": null, "role": null,
  "permissions": ["TICKET_SUBMIT", "TICKET_VIEW_OWN", "TICKET_REPLY", "SURVEY_RESPOND"]
}
```

```json
{
  "id": "…", "name": "Example Mediator", "email": null,
  "kind": "EMPLOYEE", "anonymous": false, "scope": "SECTOR", "sectorId": "…",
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
installation-defined role has no compile-time name: everything under
`/api/admin/` requires `INSTALLATION_CONFIGURE`, whatever the route declares.
Other routes require authentication unless explicitly marked public, and so do
paths no route matches, so a visitor cannot probe which exist. `scope` bounds
which records a permission reaches — `STAFF_MANAGE` at `SECTOR` manages staff in
the actor's own sector, the same permission at `INSTALLATION` manages anyone —
but only ticket reads and the sector routes enforce it so far. Roles are edited
through the [Administration API](#administration-api), whose guard stops any edit
leaving the company with no enabled `INSTALLATION_CONFIGURE` holder.

Validation failures return `400`, invalid credentials (including disabled
accounts) `401`, access and CSRF failures `403`, missing or unreadable records
`404` (including `Company not found`), and duplicate registration, taken
company slugs and state conflicts `409`. Every error is an
`ApiError`: `{"message": "…", "fieldErrors": {"field": "first problem"}}`. Auth
errors never redirect.

### Browser sequence

1. Fetch `/api/auth/session` to decide whether to show the visitor or signed-in UI.
2. Fetch `/api/auth/csrf`, retain the returned token, and keep the `SESSION` cookie.
3. Send the token in the returned header (`X-CSRF-TOKEN`) for every POST/PUT/PATCH/DELETE,
   including registration, login, logout, and anonymous writes.
4. After a successful login — by password, access key or anonymous registration —
   fetch `/api/auth/csrf` again: the old token is invalidated with the old session.
5. After logout, discard user state and fetch a fresh CSRF token before another write.

Browser requests must send cookies (`credentials: "include"` when needed). The
setup assumes a same-origin frontend or development proxy; cross-origin
deployments need an explicit CORS and cookie policy. A route that takes no body
also accepts an empty one sent with `Content-Type: application/json`.

Cookies are HttpOnly, SameSite=Lax, and Secure by default. Deployed instances
must be served over HTTPS; behind a TLS-terminating proxy set
`TRUST_PROXY=true`, or the session plugin sees plain HTTP and never issues the
Secure cookie. Sessions expire after 30 minutes of inactivity
(`SESSION_TIMEOUT_SECONDS`): every request pushes the Redis key's expiry out
again. Keys live under `residencia:session:sessions:<id>`
(`SESSION_NAMESPACE`); live WebSocket streams use separate pub/sub channels under
`<REDIS_NAMESPACE>:topic:`. Companies share the database and the Redis namespace; a session
carries its `companyId`.

An unauthenticated visitor has no account at all and is never assigned a shared
guest identity; holding a session or CSRF cookie grants no access to private
data. That is distinct from an *anonymous consumer*, who does have a persisted
account. A tracking code can be looked up only after authentication and only
when the account already has permission to read that chamado.

Sessions name the account that signed in, checked against a schema whenever
they are read back: a session whose shape no longer matches (after a deploy that
changes it) counts as signed out rather than being trusted, so no Redis flush is
needed. The account itself is read from the database on every request that
resolves a company: an employee or consumer who is disabled or gone gets `401`
and their session is deleted, and a change to an employee's role, sector or name
or to a role's permissions or scope applies from their next request. The stored
principal holds no password, hash, key or CPF. A consumer's principal also holds
the `session_generation` it was issued at; a password reset raises the column, so
every older session counts as gone. Email verification is not implemented.

Password reset stores only the SHA-256 of a 32-byte random token
(`password_reset_token`), and its e-mail is sent directly through the mailer after
the transaction commits, not through `notification_outbox`: the link carries the
token, which must never rest in the database. A failed send is logged by error
class only, and the request still answers `204`.

The public credential endpoints are rate-limited per client IP (`429` beyond,
per minute): `AUTH_LOGIN_RATE_LIMIT` and `AUTH_KEY_RATE_LIMIT` (10),
`AUTH_REGISTER_RATE_LIMIT`, `AUTH_ANONYMOUS_RATE_LIMIT` and
`AUTH_PASSWORD_RESET_RATE_LIMIT` (5, shared by both reset endpoints). Behind a proxy,
`TRUST_PROXY=true` is needed or every caller shares the proxy's IP. A Gov.br
login for an employee already bound to a different Gov.br subject is refused
rather than rebinding it.

## The chamado

A chamado is a `Ticket`. The user flows name the same object *reclamação* or
*denúncia* when it is filed and *caso* once it is being worked, and never open
one from another, so it is one aggregate and its `type` carries the distinction.

An *atendimento* is not a row. The staff member working a chamado is its
`assignee_id`, so "Meus atendimentos" is a query over assignment, and every
routing, reply and status change is appended to `ticket_event` — the andamento
that "Status/andamento" and "Visualizar andamento" read. Mediation is a phase of
the same ticket rather than its own aggregate, because on this platform the
staff member who works a chamado is the mediator; accepting, refusing, agreeing
and formalising are event kinds, and a refusal stays distinct from a mediation
that ran and reached no agreement. What the phase needs beyond the andamento
lives in `mediation` (who mediates, the refusal, its conversation, at most one
active per chamado), `agreement` (terms and their SHA-256) and
`agreement_acceptance` (one answer per party).

Every ticket is filed under a `category`, which is what lets an arriving chamado
be graded and routed: a category names the sector that normally handles its kind
of problem and how urgently it is normally treated. Both are defaults for staff
to apply, not rules that fire on their own.

A conversation is a `conversation` row — the diagram's *conversa*, not the
Redis security session — and a ticket holds at most one per type, `ATTENDANCE`
or `MEDIATION`, so what was said during mediation stays a set of rows rather
than a date range. Messages are their own table, because a thread grows without
bound.

Attachments are rows carrying filename, content type, size, SHA-256 and a
storage key, and the database enforces that each belongs to exactly one owner:
the ticket, for "Anexar mídia" at intake, or a message, for a file sent in a
reply. Attachments have a service and HTTP layer; see
[Attachments API](#attachments-api). So do filing a chamado, listing and reading
it and its andamento, notifications and the category catalog; see
[Tickets API](#tickets-api).

Filing a chamado, reading it and its andamento, the staff transitions
(`route`, `assign`, `priority`, `resolution-path`, `resolve`, `close`),
conversations and messages, mediation and agreements, the satisfaction survey,
notifications and outbox, and dashboard analytics all have HTTP routes; see the
sections below. A new chamado starts as `SUBMITTED` and moves only along the
state machine below.

The `tracking_code` issued with every ticket is an **identifier, not a
credential**. It is short enough to read aloud and is stored in the clear, so
holding one must not by itself authorise reading a chamado. Lookup requires an
authenticated account already allowed to read the ticket; unreadable and
unknown codes both return `404`.

A **satisfaction survey** opens when a chamado is resolved: resolving creates a
`satisfaction_survey` row (one per chamado), the consumer answers it once with a
1–5 score and an optional comment, and it does **not** gate closure (a provisional
rule for the demo; see TODO.md). The dashboard reads its averages.

## Tickets API

All routes need a session and `X-Company`; unsafe methods need CSRF. Responses
are the contracts' `TicketResponse`, `TicketPage`, `TicketEventList`,
`NotificationPage` and `CategoryList`.

| Route | Behavior |
| --- | --- |
| `POST /api/tickets` | Files a chamado (`CreateTicketRequest`, `categoryId` required, the category must be enabled in the company). Consumers only (`403` for staff). Appends a `SUBMITTED` event and a notification (in-app plus an outbox e-mail) in the same transaction; priority starts as the category's default. Returns `201` with the ticket and its tracking code. |
| `GET /api/tickets` | The caller's readable chamados, paged (`TicketListQuery`: `status`, `type`, `categoryId`, `sectorId`, `assigneeId`, `q`, `from`, `to`, `sort`, `page`, `pageSize`). `q` matches the problem text literally and case-insensitively; `from` and `to` bound `createdAt`. Scope, count, order and paging run in SQL. |
| `GET /api/tickets/by-code/{trackingCode}` | Finds a ticket by its tracking code only after authentication, and only when the account may already read that ticket. Returns `404` for malformed, unknown or unreadable codes. Limited to 30 lookups per account per minute. |
| `GET /api/tickets/{id}` | One chamado; `404` when it does not exist or the caller may not read it. |
| `GET /api/tickets/{id}/events` | The andamento, oldest first. `actor.name` is the employee's or identified consumer's name, and null for the system and for an anonymous consumer. `notePublic` says whether the consumer reads the note: staff notes are internal unless the action sent `notePublic: true` (resolution path, mediation forward, reopen, close), except on events addressed to the consumer (resolution and mediation outcomes); the consumer's own and the system's notes are always public. A consumer receives `note: null` for an internal note; every event kind and date still shows. |
| `POST /api/tickets/{id}/route` | `RouteTicketRequest`. `TICKET_ASSIGN`. Moves the chamado to an enabled sector of the company (`400` otherwise); `SUBMITTED` becomes `ROUTED`. |
| `POST /api/tickets/{id}/assign` | `AssignTicketRequest`. Taking it yourself needs `TICKET_RESPOND` or `TICKET_ASSIGN`; handing it to someone else needs `TICKET_ASSIGN`, and below `INSTALLATION` scope only to an employee of your own sector (`400` otherwise). Status becomes `IN_SERVICE`; an unrouted chamado takes the assignee's sector. |
| `POST /api/tickets/{id}/priority` | `PrioritizeTicketRequest`. `TICKET_PRIORITIZE`. No status change. |
| `POST /api/tickets/{id}/resolution-path` | `ChooseResolutionPathRequest`. `TICKET_RESPOND`, by the assignee or a holder of `TICKET_ASSIGN`, from `IN_SERVICE` or `IN_NEGOTIATION`. `NEGOTIATION` → `IN_NEGOTIATION`, `OTHER` → `IN_SERVICE`, `MEDIATION` → `IN_MEDIATION` and opens a `FORWARDED` mediation. Choosing the path already in force is `409`. Appends `RESOLUTION_PATH_CHOSEN`. |
| `POST /api/tickets/{id}/resolve` | `ResolveTicketRequest`. `TICKET_RESPOND`, by the assignee or a holder of `TICKET_ASSIGN`, while `IN_SERVICE`, `IN_NEGOTIATION` or `IN_MEDIATION`; `409` while a mediation is still open. Status becomes `RESOLVED`, and a PENDING satisfaction survey opens for the consumer. |
| `POST /api/tickets/{id}/close` | `CloseTicketRequest`. `TICKET_CLOSE`, by the assignee or a holder of `TICKET_ASSIGN`, once resolved. Status becomes `CLOSED`. An unanswered survey does not block it. |
| `GET /api/tickets/{id}/satisfaction` | The chamado's survey (`SatisfactionResponse`); readable by whoever may read the chamado. `404` before it is resolved. |
| `POST /api/tickets/{id}/satisfaction` | `SubmitSatisfactionRequest` (`score` 1–5, optional `comment`). The consumer only; the chamado must be resolved or closed; `409` if already answered. |
| `GET /api/notifications` | The caller's notifications, newest first; `?unread=true\|false`. |
| `GET /api/notifications/unread-count` | `{ "count" }`. |
| `POST /api/notifications/{id}/read` | Marks one read. |
| `POST /api/notifications/read-all` | Marks every unread one read in a single statement; `204`. |
| `GET /api/categories` | Enabled categories of the company, by name. Cached per company and evicted on any admin category write. |
| `GET /api/reports/dashboard` | `REPORT_VIEW`. Dashboard aggregates (`DashboardResponse`): totals by status/type/category/sector/resolution path, mean first-response time, agreement rate and satisfaction, over an optional `from`/`to` window and bounded by the caller's scope (a sector manager sees only their sector). |

**Staff actions** (the six `POST` routes above) all read the chamado through
`canReadTicket` (`404` when the caller may not), refuse a closed chamado or a
step out of order (`409`), write version-matched (`409` when it changed since
it was read), append the matching `TicketEvent` and, when the status changes,
notify the consumer, in one transaction. Each answers with the updated
`TicketResponse`.

The state machine (`modules/tickets/actions.ts`); anything else is `409`:

| From | To |
| --- | --- |
| `SUBMITTED` | `ROUTED` (route), `IN_SERVICE` (assign) |
| `ROUTED` | `ROUTED` (route to another sector), `IN_SERVICE` (assign) |
| `IN_SERVICE` | `IN_SERVICE` (route keeps it; assign reassigns), `IN_NEGOTIATION`, `IN_MEDIATION` (resolution-path, or forwarding to mediation), `RESOLVED` |
| `IN_NEGOTIATION` | `IN_SERVICE` (resolution-path `OTHER`), `IN_MEDIATION`, `RESOLVED` |
| `IN_MEDIATION` | `IN_SERVICE` (mediation refused or ended without agreement), `RESOLVED` (once no mediation is open) |
| `RESOLVED` | `CLOSED` |
| `CLOSED` | nothing |

Route and assign apply only up to `IN_SERVICE`, so a chamado in negotiation or
mediation keeps its sector and assignee.

Who may read a chamado is decided in one place, `canReadTicket`
(`modules/tickets/access.ts`); the list uses its SQL form,
`readableTicketsCondition`, and a test checks the two agree.

**Idempotent submission.** Send `Idempotency-Key` (a UUID, compared without
regard to case) with `POST /api/tickets`. Repeating the same key and body
replays the first response, including concurrent repeats; the same key with a
different body is `409`. Keys are scoped to the account.

## Conversations API

All routes need a session and `X-Company`; unsafe methods need CSRF. Access
follows the chamado: whoever may read it (`canReadTicket`) reads its
conversations, and anyone else gets `404`.

| Route | Behavior |
| --- | --- |
| `GET /api/tickets/{id}/conversations` | The chamado's conversations (`ConversationList`). The `ATTENDANCE` conversation is opened the first time anyone looks while the chamado is open. |
| `GET /api/conversations/{id}/messages` | `MessagePage`, newest first; `nextCursor` reaches older messages (`?cursor=`, `?pageSize=`). A malformed cursor is `400`. Each message carries its author's name and its confirmed files. |
| `POST /api/conversations/{id}/messages` | `SendMessageRequest`; `201` with the `MessageResponse`. The consumer posts with `TICKET_REPLY`; staff post with `TICKET_RESPOND` when they are the assignee or hold `TICKET_ASSIGN` (`403` otherwise). A closed chamado or conversation is `409`. `attachmentIds` must be empty: files go up afterwards through `/api/messages/{id}/attachments`. A staff reply appends a `REPLIED` event. The other side is notified (`NEW_MESSAGE`): the consumer, or the assignee if there is one. An `Idempotency-Key` replays the first message for 24 hours (`200`), remembered in Redis per account. |

Messages are immutable. The web client uses an authenticated WebSocket for live
updates and falls back to polling whenever the stream is unavailable.

## Real-time API

WebSocket routes use the signed-in session cookie and the `?company=<slug>`
query parameter because browser WebSocket clients cannot set `X-Company`:

| Route | Behavior |
| --- | --- |
| `GET /api/ws/conversations/{id}?company={slug}` | Subscribes to live messages after checking `canReadTicket` before upgrade. An unreadable or missing conversation is `404`; missing/unknown companies are `404`, and an absent or wrong-company session is `401`. |
| `GET /api/ws/notifications?company={slug}` | Subscribes to notifications for the signed-in account in that company. |

Each connection first receives `{ type: "ready", companySlug }`. Conversation
messages arrive as `message.created` with the serialized `MessageResponse`;
account notices arrive as `notification.created` with notification and ticket
ids. Redis channels include the company id, and notification channels also
include account kind and id. Publishing is best effort and happens after the
database transaction commits. Connections send heartbeat pings, revalidate session and
ticket access on each heartbeat (closing immediately on logout or replacement, and terminating on
missed pongs), and the web client reconnects with capped backoff while retaining polling.

In the `MEDIATION` conversation the mediator of the active mediation may also
post (with `MEDIATION_CONDUCT`) even when not the assignee, and a consumer's
message there notifies that mediator rather than the assignee.

## Mediation API

`modules/mediation`. All routes need a session and `X-Company`; unsafe methods
need CSRF. Everything is read through `canReadTicket` (`404` otherwise, for a
mediation or agreement too), every step appends to the chamado's andamento and
writes it version-matched (`409` on a concurrent change), and the consumer is
notified. A chamado holds at most one active mediation (`FORWARDED`,
`IN_PROGRESS` or `AGREEMENT_PENDING`), enforced by the partial unique index
`mediation_one_active_per_ticket`.

| Route | Behavior |
| --- | --- |
| `GET /api/mediations` | `MEDIATION_CONDUCT`. `MediationPage` of the mediations on chamados the caller may read, newest first; `?status=`, `?page=`, `?pageSize=`. |
| `GET /api/tickets/{id}/mediations` | `MediationList`, newest first. |
| `POST /api/tickets/{id}/mediations` | `ForwardToMediationRequest`. `TICKET_RESPOND`, by the assignee or a holder of `TICKET_ASSIGN`, while `IN_SERVICE`, `IN_NEGOTIATION` or `IN_MEDIATION`. Opens a `FORWARDED` mediation (`409` if one is active); the chamado becomes `IN_MEDIATION` with path `MEDIATION`. `201`. |
| `POST /api/mediations/{id}/accept` | `MEDIATION_CONDUCT`. A `FORWARDED` mediation becomes `IN_PROGRESS` with the caller as mediator, who also becomes the assignee if there was none. Opens the chamado's `MEDIATION` conversation, or reopens the one a previous mediation closed. `MEDIATION_ACCEPTED`. |
| `POST /api/mediations/{id}/refuse` | `RefuseMediationRequest`. `MEDIATION_CONDUCT`. A `FORWARDED` mediation becomes `REFUSED` with the justification; the chamado returns to `IN_SERVICE`. `MEDIATION_REFUSED`. |
| `POST /api/mediations/{id}/close` | `CloseMediationRequest`. `MEDIATION_CONDUCT`, by the mediator, the assignee or a holder of `TICKET_ASSIGN` (`403`). An `IN_PROGRESS` or `AGREEMENT_PENDING` mediation becomes `CLOSED` and its conversation closes. `NO_AGREEMENT` expires pending agreements and returns the chamado to `IN_SERVICE` (`NO_AGREEMENT_RECORDED`); `AGREEMENT` needs an agreement in effect, which normally has already resolved the chamado and closed the mediation, so it only serves one that took effect before that rule; it keeps the chamado `IN_MEDIATION` for staff to resolve (`RESULT_FORMALISED`). |
| `GET /api/admin/mediation-settings`, `PUT` | `MediationSettingsResponse` / `UpdateMediationSettingsRequest`: the company's `responseDays` and `agreementAcceptanceDays` (calendar days, 1–90, 10 by default, `version` null until saved; a stale one is `409 VERSION_CONFLICT`). A mediation forwarded afterwards gets `responseDeadlineAt`; if no mediator takes it by then, the sweep (`MEDIATION_DEADLINE_SWEEP_INTERVAL_SECONDS`, 60 s) or a late `accept` (`409`) marks it `DEADLINE_EXPIRED`, closes its conversation, returns an `IN_MEDIATION` chamado to `IN_SERVICE` with a system `NO_AGREEMENT_RECORDED`, and tells the consumer and the assignee. An agreement proposed without `acceptanceDeadlineAt` gets now plus `agreementAcceptanceDays`. |
| `GET /api/tickets/{id}/agreements` | `AgreementResponse[]`, newest first, with each party's answer. Pending agreements past their deadline are marked `EXPIRED` as they are read. |
| `POST /api/tickets/{id}/agreements` | `CreateAgreementRequest`. `MEDIATION_FORMALIZE`, by the assignee, the active mediator or a holder of `TICKET_ASSIGN`, while `IN_SERVICE`, `IN_NEGOTIATION` or `IN_MEDIATION`. The deadline must be in the future (`400`); one pending agreement per chamado (`409`). Links the running mediation (or `mediationId`, which must belong to the chamado and be under way), which becomes `AGREEMENT_PENDING`. The company's acceptance is recorded with the terms; the consumer's is pending. `AGREEMENT_RECORDED`, `201`. |
| `POST /api/agreements/{id}/accept` | `AcceptAgreementRequest`. The consumer answers for `CONSUMER`; staff with `MEDIATION_FORMALIZE` who work the case answer for `COMPANY`. `termsHash` must be the SHA-256 of the terms (`409`); an answer already given is `409`. Past the deadline the agreement is marked `EXPIRED` and the answer is `409`. A refusal expires it (`NO_AGREEMENT_RECORDED`, the mediation goes back to `IN_PROGRESS`); every party accepting makes it `EFFECTIVE` (`RESULT_FORMALISED`). The other side is notified. An agreement in effect on a chamado in work resolves it: the terms become the `resolution`, `resolutionPath` is `MEDIATION` (or the path chosen, `NEGOTIATION` by default, outside a mediation), any open mediation closes with its conversation, the satisfaction survey opens, a `RESOLVED` event follows, and the consumer is told. A signature provider's webhook does the same as the system. Staff who may reopen (`TICKET_ASSIGN`) still can. |
| `POST /api/tickets/{id}/no-agreement` | `NoAgreementRequest`. `MEDIATION_FORMALIZE`, by the assignee, the active mediator or a holder of `TICKET_ASSIGN`, while in work. Expires pending agreements, closes any active mediation and its conversation, and returns an `IN_MEDIATION` chamado to `IN_SERVICE`. `NO_AGREEMENT_RECORDED`, `201`. |

## AI assistance

Optional and off by default, and set **per company**: each company's administrator picks
a provider, a model and, optionally, a custom endpoint, and brings the company's own API key
(`/api/admin/ai-settings`). The platform never calls a provider on a company's behalf
without that company's key. `AI_PROVIDER` only chooses what a company without settings of
its own gets (`apps/api/.env.example` lists every setting):

| `AI_PROVIDER` | A company without its own settings |
| --- | --- |
| `disabled` (default) | `GET /api/ai/status` reports `enabled: false`, the web app hides every AI control, and the other routes answer `503`. |
| `mock` | A deterministic Portuguese stand-in in the process (`src/ai/mock.ts`): keyword category matching, reclamação/denúncia classification, moderation, text polishing, summaries and toned drafts. For development, demos and tests. |

`gemini`, `openai` and `anthropic` are refused there, so a deployment that still names a
remote provider fails at startup instead of silently losing AI. The providers a company may
choose:

| Provider | Official endpoint and default model |
| --- | --- |
| `openai` | `chat/completions` at `https://api.openai.com/v1`, `gpt-4o-mini`, with a bearer key and a strict JSON schema. Any OpenAI-compatible service works through a custom endpoint. |
| `gemini` | `generateContent` at `https://generativelanguage.googleapis.com`, `gemini-2.5-flash`. The key goes in the `x-goog-api-key` header, never the URL. |
| `anthropic` | Messages API at `https://api.anthropic.com`, `claude-haiku-4-5`. Sends `x-api-key` and `anthropic-version: 2023-06-01`, with native `output_config` JSON schema output. |

**Keys.** A company's key is sealed with AES-256-GCM under `AI_SECRETS_KEY` (32 bytes,
base64), bound to the company's id, and stored in `company_ai_settings`. It is write-only:
responses carry `keyConfigured` and `keyHint` (the last four characters), never the key, and
the audit entry (`AI_SETTINGS_UPDATED`) records only what kind of change was made. Without
`AI_SECRETS_KEY` no key can be saved (`409`, and `keyStorageAvailable: false`). Losing or
changing that key makes every stored key unreadable; such a company's AI is off (logged as
`key_unreadable`) until its administrator enters the key again.

**Custom endpoints.** `customBaseUrl` must be `https://`, carry no credentials, query or
fragment, and name a public host: `localhost`, `.local`, `.internal`, single-label names and
private, loopback, link-local, CGNAT and reserved addresses are refused with `400`. Calls to a
custom endpoint go through `src/ai/endpoint-guard.ts`, which checks every address the name
resolves to at connection time (so a name re-pointed at a private address later is still
refused), follows no redirect and caps the answer at 2 MiB.

| Route | Behavior |
| --- | --- |
| `GET /api/admin/ai-settings` | `AdminAiSettingsResponse`: `enabled`, `provider`, `model`, `customBaseUrl`, `keyConfigured`, `keyHint`, `keyStorageAvailable` and `version` (null fields until the first save). |
| `PUT /api/admin/ai-settings` | `UpdateAiSettingsRequest`, replacing the settings. `apiKey` omitted keeps the stored key; it is required (`400` on `apiKey`) when none is stored and `enabled` is true, or when the provider changes. `version` mismatch is `409 VERSION_CONFLICT`. |
| `DELETE /api/admin/ai-settings` | Removes the settings and the key; the company falls back to `AI_PROVIDER`. `204`. |

All three providers
use Node's `fetch` with `AbortSignal.timeout(AI_TIMEOUT_MS)` (15 s) and ask for JSON
against a schema, parsed strictly with Zod. An upstream error status, a timeout, a
network failure or output outside the schema becomes `503 AI assistance is
unavailable`; the log records the provider and a reason code only.

**LGPD.** Prompts never attach structured identity columns (names, e-mails, CPFs,
tracking codes or keys) — authors appear only as "consumidor", "empresa" or "sistema".
Before any text reaches a remote provider, `src/ai/redact.ts` scrubs structured PII
patterns (CPFs, CNPJs, e-mails, Brazilian phone numbers, 13–19 digit space-, hyphen- or
period-grouped numbers and tracking codes) as well as known account/participant names on
the chamado from free text and category labels, replacing them with markers such as
`[CPF]` or `[NOME]`. Arbitrary third-party names typed spontaneously into free text are not
guaranteed to be caught by pattern matching alone, which is why remote providers are opt-in
per company and choosing one for real consumers still needs a legal decision; see TODO.md. Prompts,
responses and keys are never logged.

Every result is a suggestion: the API never edits a chamado, files one or sends a
message from it, and stores nothing about the request. A local moderation pass
(`src/ai/moderation.ts`, a placeholder word list) runs on every provider's text and
can only raise the verdict.

All routes need a session and `X-Company`; the `POST`s need the CSRF header and share
a per-account limit of `AI_RATE_LIMIT` requests a minute (`429`). When assistance is
off they answer `503`.

| Route | Behavior |
| --- | --- |
| `GET /api/ai/status` | `AiStatusResponse`: `{ enabled, provider }`, for any signed-in account. |
| `POST /api/ai/complaint-assist` | `ComplaintAssistRequest` (`problem`, optional `request`, the same limits as a chamado's `problem` and `proposedSolution`). `TICKET_SUBMIT`. `ComplaintAssistResponse`: improved texts, a suggested category (only one of the company's enabled categories, else `null`), the ticket type, moderation (`NONE`, `CAUTION`, `BLOCKED` with Portuguese warnings) and tips. Blocked text is returned unrewritten. |
| `POST /api/tickets/{id}/ai/summary` | Staff only (`403` for consumers). The chamado must be readable (`canReadTicket`), else `404`. `TicketAiSummaryResponse`: summary, key points, a suggested next step and the consumer's sentiment (`CALM`, `FRUSTRATED`, `URGENT`). |
| `POST /api/tickets/{id}/ai/reply-draft` | `TicketAiReplyDraftRequest` (`tone`: `EMPATHETIC`, `FORMAL`, `OBJECTIVE`). Staff who may answer the consumer in the conversation: `TICKET_RESPOND` as assignee or with `TICKET_ASSIGN`, or the active mediator (`403`); unreadable is `404`, a closed chamado `409`. `TicketAiReplyDraftResponse`: the draft and its moderation. |

In the web app the consumer's "Informar problema" step offers "Revisar com IA" with an
opt-out checkbox; the suggestion is previewed and applied only through "Aplicar
sugestão" (text) or "Usar categoria e tipo sugeridos". Staff get "Resumo assistido por
IA" on the chamado and a tone selector on "Responder atendimento", whose draft reaches
the reply field only through "Usar no campo de resposta" and is never sent by itself.

## Administration API

Company administration. All routes need a session, `X-Company` and, on writes,
the CSRF header. Everything under `/api/admin/` requires `INSTALLATION_CONFIGURE`
(`403` otherwise, `401` for a visitor); the sector writes require
`SECTOR_MANAGE`, and the sector list is open to any staff account (`403` for a
consumer), because staff need it to route work. Request and response shapes are `admin.ts`, `catalog.ts` and `company.ts` in
the contracts.

| Route | Behavior |
| --- | --- |
| `GET /api/admin/employees` | The company's staff, paged, by name (`EmployeeListQuery`: `roleId`, `sectorId`, `enabled`, `q`, `page`, `pageSize`). `q` matches name or email literally and case-insensitively, never the CPF. |
| `POST /api/admin/employees` | Provisions an employee (`CreateEmployeeRequest`): eleven unformatted digits with valid check digits, a `roleId`, optionally `sectorId` and `email`. `password` (12–128 characters), the initial password the administrator hands over. `201`. The CPF is stored and never returned. |
| `PATCH /api/admin/employees/{id}` | Changes `name`, `email`, `roleId`, `sectorId` or `enabled`; `null` clears email and sector. |
| `PUT /api/admin/employees/{id}/password` | Replaces the employee's password (`SetEmployeePasswordRequest`: `password`, optional `version`) and ends their sessions. Staff have no e-mailed reset; this is how a forgotten password is replaced. Audited as `EMPLOYEE_PASSWORD_SET`, without the password. |
| `GET /api/admin/roles` | The company's roles with `description`, `systemRole` and permissions by name. |
| `PATCH /api/admin/roles/{id}` | Changes `name`, `description` or `scope`. A seeded role keeps its immutable `code`. There is no route to create or delete roles. |
| `PUT /api/admin/roles/{id}/permissions` | Replaces the role's whole set of `Permission` names (stored as bits; bits this build does not know are kept). |
| `GET /api/admin/categories` | Every category, disabled ones included (the public `GET /api/categories` lists only enabled ones). |
| `POST /api/admin/categories` | Creates one (`201`); `defaultSectorId` must be a sector of the company. |
| `PATCH /api/admin/categories/{id}` | Changes any field, `enabled` included. |
| `GET /api/company/sectors` | Every sector of the company, by name, to any signed-in employee whatever their permissions or scope. |
| `POST /api/company/sectors` | Creates one (`201`). |
| `PATCH /api/company/sectors/{id}` | Changes `name`, `description` or `enabled`. |
| `GET /api/company/branding` | The exception to the session rule: public, but still needs `X-Company` (`404 Company not found` without it). The company's `slug`, `tradeName` and branding (`logoUrl`, `primaryColor`, `secondaryColor`, `backgroundColor`, `termsOfUse`, `supportChannels`), each `null` until an administrator sets it (`PublicCompanyBrandingResponse`). Never the legal name or CPF/CNPJ. |
| `GET /api/admin/branding` | The same branding plus `companyId`, `legalName`, `cpfCnpj` and `updatedAt` (`null` before the first edit) (`AdminCompanyBrandingResponse`). |
| `PATCH /api/admin/branding` | `UpdateCompanyBrandingRequest`: any of the branding fields; an omitted one is kept, `null` clears it, `{}` is `400`. Colors are `#rrggbb` (stored lowercase); `logoUrl` must be `http://` or `https://`, up to 500 characters. The first edit creates the company's branding row. |

`SECTOR_MANAGE` can be given to a role of narrower scope than `INSTALLATION`.
Such a holder still lists every sector, but edits only their own, gets `404` on
a write to any other, and cannot create one (`403`).

**Errors.** `400` for invalid input, and for a `roleId`, `sectorId` or
`defaultSectorId` in a body that is not a row of this company; `404` for an id in
the path that is not (another company's is indistinguishable from a missing
one); `409` for a duplicate (employee CPF per company, role, sector or category
name per company), for a row that changed between being read and written, and
for the lockout guard below.

**Concurrent edits.** Sectors, categories, employees, roles and the admin
branding carry `version` (branding's is `null` before the first edit). Every
PATCH, and the role permissions PUT, may send the `version` it read; when the row
has changed since, the answer is `409` with `code: "VERSION_CONFLICT"`, and the
same code marks a write that lost a race with another. A body holding only
`version` is `400`, like `{}`. Omitting it skips the check.

**Lockout guard.** A change that would leave the company with no enabled
employee whose role holds `INSTALLATION_CONFIGURE` is `409`: disabling an
employee, moving one to another role, or replacing a role's permissions without
it. The write takes a per-company advisory lock before reading and counts the
administrators left before committing, in one transaction, so two requests that
each remove a different one of the last two cannot both succeed.

**Changes reach signed-in staff at once.** The access hook reloads the employee
and their role on every request, so disabling someone (`401`, session ended) or
cutting a role (`403` on what it no longer allows) takes effect on their next
request.

A role may hold `INSTALLATION_CONFIGURE` only with the `INSTALLATION` scope: adding
the permission to a role of another scope, or moving a role that holds it off
`INSTALLATION`, is `409`, and the `role` table refuses the combination too.

## Attachments API

Files never pass through the API. A client asks for an upload URL, sends the
file straight to storage, then confirms it. All routes below need a session,
and the POSTs need the CSRF header.

| Method and path | Behavior |
| --- | --- |
| `POST /api/tickets/{ticketId}/attachments` | Starts an upload filed with the chamado itself ("Anexar mídia"). Only the consumer who filed it, while it is open. Body `{ "filename", "contentType", "size" }`. Returns `201` with the pending attachment and an upload target. |
| `POST /api/messages/{messageId}/attachments` | The same for a message, by its author only, while its conversation and chamado are open. |
| `PUT {upload.url}` | The file itself, sent to storage with exactly the returned `headers`, before `expiresAt`. No session or CSRF: the signature in the URL is the authorization. |
| `POST /api/attachments/{id}/complete` | Confirms the upload. `200` with the attachment, now `READY`. Safe to repeat. |
| `GET /api/tickets/{ticketId}/attachments` | Confirmed files filed with the chamado itself, oldest first. |
| `GET /api/messages/{messageId}/attachments` | Confirmed files sent with one message. |
| `GET /api/attachments/{id}` | Metadata. |
| `GET /api/attachments/{id}/content` | `302` to a short-lived storage URL that serves the file as a download. Opened as a plain link, which cannot send `X-Company`, so this route (and no other) also reads `?company=<slug>` when the header is absent. The session must still belong to that company: under another, the answer is `401`. |

```json
{
  "attachment": {
    "id": "…", "ticketId": "…", "messageId": null, "status": "PENDING",
    "filename": "fatura.pdf", "contentType": "application/pdf", "sizeBytes": 48213,
    "sha256": null, "uploadedByKind": "CONSUMER", "uploadedAt": "2026-10-01T17:00:00.000Z"
  },
  "upload": {
    "method": "PUT", "url": "https://…",
    "headers": { "Content-Type": "application/pdf", "If-None-Match": "*" },
    "expiresAt": "2026-10-01T17:05:00.000Z"
  }
}
```

**What the upload URL enforces.** It is signed for one key, the content type
and the exact size, and with `If-None-Match: *`, so storage itself refuses
another type (`403`), another length (`403`) or a second upload to the same
key (`412`). It expires after `ATTACHMENT_UPLOAD_URL_TTL_SECONDS` (5 minutes).
A presigned URL cannot inspect the bytes, so confirmation does: it checks the
object exists and has the declared size, and reads its first 12 bytes to
recognise the type. A mismatch deletes the object and the reservation and
answers `400` (size) or `415` (type).

**Reservations.** Starting an upload reserves room against the per-chamado
limits under a row lock on the chamado, so a burst of requests cannot
overshoot them. Until confirmed, an attachment is `PENDING`: only its uploader
sees it, and nobody can list or download it. Unconfirmed reservations expire
with their URL and stop counting; a background job deletes them and whatever
was uploaded for them. Starting uploads is rate-limited per account
(`ATTACHMENT_UPLOAD_RATE_LIMIT` per minute, `429` beyond).

**`sha256`** is null until the same background job reads the confirmed file
back from storage and hashes it. A hash the client sent would prove nothing.
The job runs every `ATTACHMENT_MAINTENANCE_INTERVAL_SECONDS` in each API
instance; every step is idempotent, so several instances can run it.

**Who can read.** Whoever may read the chamado may read every file on it, and
anyone else gets `404` as though it did not exist. A consumer reads what they
filed, anonymous or not. An employee reads what they are assigned, and with
`TICKET_VIEW_ALL` whatever their scope reaches: their own sector at `SECTOR`,
everything at `INSTALLATION`. `FILIAL` reaches only the employee's own sector
for now. A chamado still in triage has no sector, so only installation scope
reaches it. A tracking code grants nothing.

**Who can write.** Only the consumer attaches to the chamado directly; staff
send files through their own messages, and only a message's author attaches to
it. A closed chamado or conversation accepts nothing (`409`), including uploads
started before it closed, but its files stay readable.

**What is accepted.** The type is recognised from the file's leading bytes;
the declared type and the extension only have to agree with it. JPEG, PNG,
WebP and PDF are recognised, PDFs must start with `%PDF-` at byte zero, and
HTML, SVG and XML are never accepted. The filename is a label, cleaned before
storage: path segments, control and bidi-override characters and characters
Windows reserves are removed, it is cut to 150 characters, and its extension is
made to match the type (`programa.exe` holding a PNG becomes
`programa.exe.png`). Storage keys are
`companies/{companyId}/tickets/{ticketId}/{attachmentId}` and never exposed.

**Limits** are placeholders, not agreed rules:

| Variable | Default |
| --- | --- |
| `ATTACHMENT_MAX_FILE_SIZE` | `10MB` per file |
| `ATTACHMENT_MAX_FILES_PER_TICKET` | `20` files per chamado, reservations included |
| `ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET` | `50MB` per chamado |
| `ATTACHMENT_ALLOWED_TYPES` | all four recognised types |

**Downloads** are served with `Content-Disposition: attachment`, so a file is
saved, never rendered. Local storage also sends
`Content-Security-Policy: default-src 'none'; sandbox`; S3-compatible stores
serve from their own origin, outside the application's. A frontend that
previews images should fetch the bytes and show them from a blob URL.

**Errors:**

| Status | When |
| --- | --- |
| `400` | Invalid request, or the uploaded file is not the declared size |
| `403` | Readable, but not the caller's to attach to; at storage, a signature mismatch |
| `404` | Missing, pending for someone else, or not readable by the caller |
| `409` | Closed chamado or conversation, a per-chamado limit, an expired upload, or nothing uploaded yet |
| `412` | At storage: something was already uploaded to that URL |
| `413` | Declared size over the per-file limit |
| `415` | Type not accepted, declared or found |
| `429` | Too many upload requests (see also the auth limits under Authentication) |

### Audit log

Confirming an upload logs `attachment uploaded` (`action: upload`, `result:
CREATED`), issuing a download URL logs `attachment downloaded` (`result: OK`),
and a failed start, confirmation or download logs `attachment rejected`
(`result: REJECTED`, `statusCode`, and `reason`, the error's class name). Each
line carries `audit: "attachment"`, `companyId`, `actorKind`, and `ticketId`,
`attachmentId` and `sizeBytes` where known (a file on a message names the
chamado its message belongs to). Never logged: filenames, storage keys, account ids, CPFs, exception
messages or URLs. An error thrown by the store reaches the log as a
`StorageFailure` naming only error classes. Confirming an already confirmed
upload logs nothing. Request logs replace the token of the local storage URLs
(`/api/storage/local?token=<redacted>`).

### Storage

`STORAGE_TYPE` selects where bytes go; any other value stops startup.

- `local` (default) keeps files under `STORAGE_LOCAL_ROOT` (default
  `data/attachments`, git-ignored). The API imitates presigned URLs: it signs a
  short-lived token and serves the upload and download routes
  (`/api/storage/local?token=…`) itself, so clients follow the same flow.
  Files are written beside their target and hard-linked into place, so a
  reader never sees half a file and nothing is replaced.
- `s3` uses one private bucket on AWS S3, Cloudflare R2, MinIO, or any
  S3-compatible store. Startup fails if the bucket is missing or unreachable.

| Variable | Meaning |
| --- | --- |
| `STORAGE_S3_BUCKET` | Required. One per installation; it must already exist. |
| `STORAGE_S3_REGION` | Default `us-east-1`; `auto` on R2. |
| `STORAGE_S3_ENDPOINT` | Blank for AWS; the store's URL otherwise. |
| `STORAGE_S3_PATH_STYLE` | `true` for MinIO and R2. |
| `STORAGE_S3_ACCESS_KEY`, `STORAGE_S3_SECRET_KEY` | Both or neither. Blank on AWS uses the default credential chain (environment, profile, instance or container role). |

Browsers upload and download directly, so the bucket needs a CORS rule allowing
the frontend's origin to `PUT` with the `Content-Type` and `If-None-Match`
headers, and to `GET`.

**Cloudflare R2.** Create a private bucket, then under R2 → Manage API tokens
create a token with *Object Read & Write* on that bucket only. Then:

```sh
STORAGE_TYPE=s3
STORAGE_S3_BUCKET=residencia-attachments
STORAGE_S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
STORAGE_S3_REGION=auto
STORAGE_S3_PATH_STYLE=true
STORAGE_S3_ACCESS_KEY=<Access Key ID>
STORAGE_S3_SECRET_KEY=<Secret Access Key>
```

R2 supports the `If-None-Match` and signed-header checks the upload URL relies
on, but this has only been run against MinIO.

**MinIO locally:**

```sh
docker compose --profile s3 up -d minio
docker compose port minio 9000   # e.g. 0.0.0.0:32770
docker compose exec minio mc alias set local http://localhost:9000 residencia residencia-secret
docker compose exec minio mc mb local/residencia-attachments
# then, in apps/api/.env:
STORAGE_TYPE=s3
STORAGE_S3_BUCKET=residencia-attachments
STORAGE_S3_ENDPOINT=http://localhost:32770
STORAGE_S3_PATH_STYLE=true
STORAGE_S3_ACCESS_KEY=residencia
STORAGE_S3_SECRET_KEY=residencia-secret
```

MinIO no longer publishes community images to Docker Hub or Quay, so Compose
uses Chainguard's build of it. Its data lives in the container and is lost when
the container is removed.

## Redis queue, topic and cache

`src/lib/redis/` holds three small factories over the node-redis client:
`createQueue`, `createTopic` and `createCache`, decorated as `app.queue`,
`app.topic` and `app.cache` by `plugins/redis-infra.ts`. Key prefixes derive from
`REDIS_NAMESPACE` (default `residencia`): `<ns>:queue:<name>` (a list, LPUSH in,
RPOP out, so FIFO), `<ns>:queue:<name>:dlq` (dead letters), `<ns>:topic:<name>`
(pub/sub, raw JSON, no envelope) and `<ns>:cache:<name>::<key>` (JSON, TTL per
name: roles 2h, sectors 1h, categories 1h, installation-config 1h, else
`REDIS_CACHE_DEFAULT_TTL_SECONDS`; null is never cached).

- `scheduleQueueWorkers` (`lib/redis/worker-runner.ts`) drains registered workers
  on an interval in this process (`QUEUE_WORKER_INTERVAL_SECONDS`; 0 turns it off),
  mirroring the attachment maintenance scheduler.
- Delivery is at most once: a message is removed before it is processed, so a
  crash mid-work loses it. A failing worker is retried at once with no backoff,
  up to `REDIS_QUEUE_MAX_ATTEMPTS`, then dead-lettered; a payload failing its
  Zod schema goes straight to the dead-letter list. `requeueFromDlq` is manual.
- Topics keep nothing: a subscriber sees only what is published while connected.
  Subscribing and blocking pops each use a duplicate connection, closed by `close()`.
- The category list is cached per company and evicted on any admin category write.
  The account/role lookup is deliberately **not** cached: a permission change must
  take effect on the next request.

## Notifications and e-mail

Notifications are written with `enqueueNotification` (`modules/notifications/outbox.ts`)
in the same transaction as the change that triggers them — a chamado received,
routed, assigned, resolved or closed, a reassignment to a new mediator, or a new
message. It writes two rows: the in-app `notification` the recipient reads through
`/api/notifications`, and a `notification_outbox` row (channel `EMAIL`, status
`PENDING`) for background delivery.

A poller (`NOTIFICATION_DISPATCH_INTERVAL_SECONDS`; 0 off) moves PENDING rows onto
the `notifications` queue (`PENDING → QUEUED`, a conditional update so two instances
never enqueue one twice). The dispatch worker resolves the recipient's e-mail,
sends it through `app.mailer`, and marks the row `SENT`; a recipient with no address
is `SKIPPED`. A send failure is retried through the queue and, on the final attempt,
the row is marked `FAILED` and dead-lettered. The poller and worker run as the table
owner, across companies, outside row-level security — like attachment maintenance.

`app.mailer` (`mail/`) is injected like storage and the Gov.br client. The default
`MAIL_TRANSPORT=log` records an e-mail attempt without its body. Set
`MAIL_TRANSPORT=smtp` and configure `MAIL_SMTP_HOST` to deliver through a standard
SMTP relay such as AWS SES SMTP or local Mailpit. Port 587 with
`MAIL_SMTP_SECURE=false` uses STARTTLS when offered; set `MAIL_SMTP_REQUIRE_TLS=true`
to require it. Use `MAIL_SMTP_SECURE=true` for implicit TLS, usually on port 465.
SMTP credentials are optional, but both `MAIL_SMTP_USER` and `MAIL_SMTP_PASS` must
be set together. Connection, greeting, and socket timeouts use
`MAIL_SMTP_TIMEOUT_SECONDS` (15 by default). Keep credentials out of source control.
SMTP failures are reduced to safe error metadata before the dispatch worker retries.

**Mailpit locally (optional):**

```sh
docker compose --profile mail up -d
pnpm compose:env
```

When `mailpit` is running, `pnpm compose:env` configures `MAIL_TRANSPORT=smtp`,
`MAIL_SMTP_HOST=localhost`, `MAIL_SMTP_PORT=<mapped 1025 port>`, and
`MAIL_SMTP_SECURE=false` automatically (unless a non-local custom `MAIL_SMTP_HOST`
is already configured in `apps/api/.env`) and prints the Mailpit Web UI address
(`http://localhost:<mapped 8025 port>`).

## Tests

```sh
docker compose up -d postgres redis
pnpm compose:env
pnpm test
```

Tests live in `apps/api/test`, mirroring `src/`, in two Vitest projects:

- **unit** (`*.test.ts`) needs nothing running, except the S3 adapter's
  contract test, which runs only when `TEST_S3_ENDPOINT` is set.
- **integration** (`*.integration.test.ts`) runs against real PostgreSQL and
  Redis, one file at a time. A global setup creates the test database if it is
  missing and applies every migration, so the tests see exactly the schema
  production gets.

`pnpm compose:env` writes `TEST_DATABASE_URL`, `TEST_REDIS_URL` and, when
MinIO runs, `TEST_S3_ENDPOINT`. Without them the defaults are
`postgresql://myuser:secret@localhost:5432/residencia_test` and
`redis://localhost:6379`. The S3 bucket (`TEST_S3_BUCKET`, default
`residencia-test-attachments`) is created if missing, and `TEST_S3_ACCESS_KEY`
and `TEST_S3_SECRET_KEY` default to the Compose credentials. Both storage
adapters pass the same contract test.

Integration tests clear every table in the test database, companies and roles
included, and use the Redis namespace `residencia:test:session`, so run one
suite at a time per database. The harness creates a company (`test-company`)
and its test browser sends it as `X-Company`. Requests go through Fastify's
`inject` with a cookie-keeping test browser, so sessions really round-trip
through Redis; nothing mocks a login. Staff cannot reach Gov.br in a test, so a
test-only route establishes the same session the Gov.br callback does, within
the request's company; the Gov.br start and callback themselves run against a
fake provider client.

Coverage includes visitor boundaries, CSRF, registration validation and
uniqueness races, credential failures, disabled-account login, Redis session
rotation, expiry, logout and stale shapes, permission-based admin routes,
access-key issuance and reuse, a Gov.br login reaching only a provisioned
employee, the pinned `Permission` bits and the roles signup creates, every
schema constraint the chamado relies on, and the attachment contract including
concurrent uploads against the per-chamado limit. `tenancy.integration.test.ts`
proves row-level security isolates companies (it fails if `withCompany` stops
switching role, since the test user is a superuser), that composite foreign
keys refuse cross-company references, and that every company-owned table has a
policy and grant; `companies.integration.test.ts` covers signup, the header,
sessions across companies and Gov.br within a company.
`admin-staff.integration.test.ts` and `admin-catalog.integration.test.ts` cover the
administration routes, including the lockout guard under concurrency.

### Frontend company access

The frontend asks for a company slug before loading its routes. It validates the
selection through `/api/auth/session` and remembers it in sessionStorage for that
tab. API calls send `X-Company`; the optional Gov.br link sends `?company=`.
“Trocar empresa” opens the selector and reloads the app after a successful selection,
discarding cached company data. This does not create concurrent company sessions:
the backend still uses one session cookie. The staff sign-in page always shows the
CPF and password form, plus a Gov.br link when `staffSignIn` is `GOVBR`.

For local development, Vite proxies `/api`, `/oauth2` and `/login/oauth2` to
`VITE_API_PROXY_TARGET` (default `http://localhost:8080`). Configure the Gov.br
callback and post-login redirect to return through the frontend origin.
The administration screens call the [Administration API](#administration-api);
note that its routes are gated more narrowly than the screens (see TODO.md).

### Category catalog

`GET /api/categories` requires an authenticated account (anonymous consumers
included) and `X-Company`. It returns enabled categories for that company, sorted
by name, using `CategoryList`. An unconfigured company receives an empty array.
Category administration is in the [Administration API](#administration-api).

## License

This project is licensed under the [MIT License](LICENSE).
