# Backend implementation TODO

Based on visual review of all six flows in [userflows.png](userflows.png) and
the current source code. Follow [AGENTS.md](AGENTS.md) for repository guidance.
Unchecked items are planned work, not implemented features. Ordering below is
a proposed dependency sequence, not an agreed MVP. Engineering tasks are derived
from the flows; unspecified product rules are listed as decisions to resolve.

For assignable research/decision cards, see [TRELLO_QUESTIONS.md](TRELLO_QUESTIONS.md).
Track implementation here; record agreed answers and link their follow-up work
from the corresponding question card.

Confirmed: a hosted self-service with many companies in one database. Every
company-owned table has a `company_id`, enforced by PostgreSQL row-level
security; a request names its company with `X-Company: <slug>`; public signup
creates companies. This supersedes the earlier one-company-per-database and
schema-per-tenant decision. Filiais remain.
Confirmed: `Consumer` and `Employee` are separate aggregates, because they
authenticate in unrelated ways. There is no single user table, and roles
describe staff only.
Authentication uses Redis-backed server sessions; Redis will also support
WebSocket signaling later, using separate keys/channels.

## 1. Establish a working baseline

- [x] Honor intentional Company removal, remove obsolete CRUD references, and
  remove `companyId` from sector DTOs. Preserve migration history.
- [x] Port the backend from Java/Spring Boot to Node and TypeScript: a pnpm and
  Turborepo monorepo with the API in `apps/api` (Fastify, Zod, Drizzle) and the
  request/response schemas shared from `packages/contracts`. Every HTTP contract,
  status code and stored rule carried over, and the Java tests were ported.
- [x] Choose the persistence layer. Prisma 8 was trialled first: its release
  candidate rejected every hand-written CHECK constraint as a failed migration,
  because it compares the expression text with PostgreSQL's rewritten form, and
  its packages needed a version override to build. Drizzle round-trips them.
- [x] Replace Flyway V1–V7 with one Drizzle baseline matching the V7 schema, minus
  the unused `company` table, plus a migration seeding the three staff roles.
- [x] Remove the Java tree (`src/`, `pom.xml`, `mvnw`, `mvnw.cmd`, `.mvn/`); it
  remains in git history before the port.
- [x] Establish database-backed tests against real PostgreSQL and Redis, using
  an isolated test database (`residencia_test`) and Redis namespace.
- [x] Document a verified local startup procedure and required configuration
  (README and `apps/api/.env.example`).
- [ ] Add CI running lint, typecheck, `drizzle-kit check` and the test suite
  against PostgreSQL and Redis services (CI in `.github/workflows/ci.yml` already
  runs `lint`, `typecheck`, `test`, and `build` against PostgreSQL and Redis;
  only `drizzle-kit check` remains to be added).

## 2. Settle contracts and domain decisions

- [x] Represent reclamação and denúncia as enum values assigned to `Call`:
  `CallType.RECLAMACAO` and `CallType.DENUNCIA` through `Call.type`.
- [x] Define how `caso`, `atendimento`, mediation and conversations relate to the
  chamado. `caso` is the chamado, so `Ticket` is one aggregate and `TicketType`
  carries reclamação versus denúncia. An `atendimento` is not a row: the staff
  member working a chamado is its `assigneeId`, and `TicketEvent` records the
  andamento. Mediation is a phase of the same ticket, recorded as event kinds,
  because the staff member who works a chamado is the mediator. A conversa is
  `Conversation`, one per ticket per `ConversationType`.
- [ ] Define the differing workflow and access rules for the two ticket types.
  They share the model; the diagram shows no denúncia submission path.
- [x] Decide whether mediation needs its own aggregate after all. The ticket
  stays the aggregate (status `IN_MEDIATION`, each step an event kind), and a
  `mediation` table holds what the phase needs beyond that: its mediator (who
  may differ from the assignee), refusal, conversation and timestamps, at most
  one active per chamado. `agreement` and `agreement_acceptance` hold the terms
  put to the parties and each party's answer.
- [x] Define auth roles as rows in `role` with a `Permission` bitmask and an
  `AccessScope`. Roles describe staff only and are seeded as `MEDIATOR`,
  `MANAGER` and `ADMIN`, each with an immutable `RoleCode`; `EMPLOYEE` merged
  into `MEDIATOR`. Consumers reference no role: their capabilities are
  `CONSUMER_PERMISSIONS`, fixed in code, so no administrator edit can widen
  them. Public signup creates only a consumer.
- [x] Let administrators edit roles (`GET /api/admin/roles`, `PATCH`
  `/api/admin/roles/{id}`, `PUT …/permissions`), with the lockout guard: no edit
  to an employee's status or role, or to a role's permissions, may leave the
  company without an enabled `INSTALLATION_CONFIGURE` holder, serialised by a
  per-company advisory lock and tested under concurrency. Seeded roles keep their
  `code` and there is no delete route.
- [ ] Let administrators create (and delete) custom cargos. Deleting needs a
  rule for employees still holding the role, and the seeded roles must stay
  undeletable (`system_role`).
- [ ] Enforce `AccessScope` in services, so a Gerente's staff and call
  permissions reach only their own sector.
- [ ] Complete sector membership, per-operation permissions, case ownership,
  and whether anything of the Java scaffolding's `Collaborator` (id, CPF, name;
  not ported) is needed beyond `Employee`. An employee belongs to exactly one
  company; a person staffing two has two `employee` rows.
- [x] Define allowed transitions between `TicketStatus` values, including
  assignment, negotiation, mediation referral, resolution, survey and closure.
  The state machine is documented in `modules/tickets/actions.ts` and the
  README's Tickets API: route and assign up to `IN_SERVICE`; `resolution-path`
  between `IN_SERVICE`, `IN_NEGOTIATION` and `IN_MEDIATION`; a refused mediation,
  or one ending without agreement, returns the chamado to `IN_SERVICE`; one
  closed with agreement leaves it `IN_MEDIATION` for staff to resolve; resolving
  needs no mediation open; closing follows resolution; nothing follows closure.
- [ ] Clarify “outra solução” beyond recording it: `OTHER` returns the chamado
  to `IN_SERVICE` with the path noted and nothing else.
- [ ] Decide whether an agreement that takes effect should resolve the chamado
  by itself. Today staff close the mediation with `AGREEMENT` and then resolve,
  which opens the survey; nothing enforces the agreement's terms afterwards.
- [ ] Confirm whether satisfaction responses are optional and whether an
  unanswered survey can prevent closure; the diagram specifies sequence only.
  **Provisionally modelled for the demo:** `satisfaction_survey` with a 1–5 score
  and optional comment, opened at RESOLVED and not gating closure (see Integration
  follow-up). Settle the scale and optionality, then make this final.
- [x] Implement email/password registration and login with Redis sessions,
  CSRF protection, session rotation, logout, and current-user/session endpoints.
- [x] Split accounts into `Consumer` and `Employee` aggregates: consumers sign
  in with a password or an access key, employees with CPF and password (and
  optionally Gov.br).
- [x] Implement anonymous consumer accounts. `POST /api/auth/anonymous` mints a
  consumer whose identity columns are all null, returns an `AccessKey` once and
  signs them in; `POST /api/auth/key` signs them back in. The key is stored as
  an indexed clear selector plus a hashed verifier, so a lost key cannot be
  recovered or reissued.
- [x] Specify what “gov” means: staff sign in through Gov.br OIDC, which
  authenticates but authorizes nothing, since any citizen can hold an account
  there. `resolveGovLogin` fails the login unless an `employee` row already
  exists, matched on the verified CPF claim and never on the self-asserted
  email; the subject binds to the row on first login, and authorities always
  come from the employee's role.
- [ ] Run Gov.br login against the real provider and decide whether to require a
  confiability level (selo). It has only been exercised through a mocked OIDC
  user (Java) and a stand-in session route (Node), and no client is configured.
  Login Único is only for public bodies, so this project cannot obtain one; staff
  sign in with CPF and password instead (2026-12-09). The Node callback answers a refused login
  with a 401 JSON error rather than redirecting; confirm what the frontend wants.
- [x] Implement password recovery for identified consumers (e-mail link,
  `/esqueci-senha` and `/redefinir-senha` in the web app). Staff have no e-mailed
  reset: an administrator replaces a forgotten staff password.
- [ ] Decide whether identified consumers must verify their e-mail.
- [x] Settle authenticated tracking-code lookup: the code is an identifier,
  never a credential. `GET /api/tickets/by-code/:trackingCode` requires an
  authenticated session and enforces `canReadTicket` (`404` for unreadable,
  malformed, and unknown codes).
- [x] Specify unauthenticated anonymous tracking-code access (decided
  2026-12-02): a visitor types the code on `/chave`, which is also the anonymous
  consumer's access key once they have filed, and is signed in as that consumer;
  replies go through that session. No lookup or reply works without signing in.
  Upgrading the account (`POST /api/auth/upgrade`) keeps the case. There is
  deliberately no recovery of the access key: only its hash is stored.
- [ ] Let an anonymous consumer attach contact details to stop being anonymous,
  and add access-key rotation and revocation.
- [ ] Confirm AI opt-in/opt-out wording and moderation behavior from the sticky
  note. The manual path and failure behavior are implemented (section 9); the
  wording and the moderation rules are placeholders.
- [ ] Define report indicators, filters, export formats, notification triggers
  and channels, and the scope of configurable service flows.

## 3. Identity and sectors

- [x] Multi-company: `company` table (slug, legal name, trade name, CPF/CNPJ),
  `company_id` and composite foreign keys on every company-owned table, per
  company uniqueness, PostgreSQL row-level security through `residencia_app` and
  `withCompany`, the `X-Company` header, companyId in the session, Gov.br
  `?company=`, company-prefixed storage keys, and public signup creating the
  company, its seeded roles and its administrator. Isolation is tested against
  a superuser connection, so the tests fail if RLS stops applying.
- [ ] Decide how a company's CPF/CNPJ is verified. It is check-digit validated
  but not unique and not proven: anyone can sign up as anyone, so a squatter can
  register a real company's document (not blocked on purpose) and sign up with
  that company's name. Options: a Receita Federal lookup, a verification step
  before a company can be used by consumers, or a claim/dispute process. Also
  decide the alphanumeric CNPJ, which the Receita begins issuing in July 2026
  and which the digits-only column and validator reject.
- [x] Build company branding (logo, UI colors, terms of use, support channels):
  `company_branding` table with RLS, `GET /api/company/branding`,
  `GET`/`PATCH /api/admin/branding`, and the frontend theme and `Identidade
  visual` admin UI (`/administracao/identidade`). Additional company
  configuration beyond branding remains open below.
- [ ] Decide custom domains: `X-Company` is a slug the frontend must know; a
  company at its own domain would need a domain-to-company mapping and a
  decision on cookies (one `SESSION` cookie serves one company at a time).
- [ ] Decide what disabling or deleting a company means (the header already
  rejects a disabled one), whether signup needs email verification or a
  captcha, and which slugs beyond the short reserved list in the contracts
  should be refused.
- [ ] Decide whether one person using several companies in one browser needs
  concurrent sessions (a cookie per company) rather than the v1 limit of one.
- [ ] Run the migrating database user with `CREATEROLE` in production, or
  create `residencia_app` beforehand: migration 0004 creates it. Document the
  production database roles and add CI that proves migrations run as a
  non-superuser.
- [ ] Add per-tenant limits and a way to operate across companies (support,
  billing): all of it runs as the table owner today, outside RLS.

- [x] Replace blanket `/api/**` access with explicit public auth endpoints,
  authenticated defaults, and an ADMIN boundary for `/api/admin/**`.
- [x] Anonymous submission and tracking go through the anonymous consumer's
  session (`POST /api/auth/anonymous`, then `POST /api/auth/key` with the code).
- [x] Provision privileged accounts without public role escalation or default
  credentials. A company's first administrator is created by its signup
  (`POST /api/companies`, with the password chosen there), which replaced
  `BOOTSTRAP_ADMIN_CPF`; administrators create the rest.
- [x] Throttle the public credential endpoints (login, key, register, anonymous)
  and company signup per IP. The key is the IP, never the account, since these
  endpoints mint or accept accounts.
- [ ] Add account lockout, and throttling beyond those endpoints.
- [x] Support administrator user creation, role assignment, details and
  deactivation (`/api/admin/employees`: list, create with a validated CPF,
  patch, set password). Creating the row, with an initial password, is what
  provisions staff access.
- [x] Make account changes reach signed-in staff. The auth hook re-reads the
  employee and their role (one join, inside `withCompany`) on every request that
  resolves a company and builds `request.account` from those rows: a disabled or
  deleted employee gets 401 and their session is ended, and a role's permissions
  or scope, the employee's role, sector and name take effect on the next request.
  `GET /api/auth/session` and `/me` report the refreshed account. Consumers are
  re-read the same way (`enabled`). The session principal no longer holds the CPF.
  Still open: nothing asks Gov.br again, so a citizen the provider revoked stays
  in until the row is disabled; the lookup is uncached (cache with a short TTL if
  it shows up in profiles).
- [x] Keep database error parameters out of the logs (`databaseErrorLog`, used by
  the error plugin).
- [x] Allow `INSTALLATION_CONFIGURE` only on `INSTALLATION`-scoped roles (409 in the
  roles routes, `role_configure_needs_installation_scope` CHECK, lockout guard
  counting scope). The migration (0008) fails on a database that already holds
  such a role; widen or strip it first.
- [x] Add sector persistence: `sector` exists and `employee.sector_id`
  references it.
- [x] Sector list, create and update (`/api/company/sectors`); create and update
  need `SECTOR_MANAGE` and a holder whose role is narrower than `INSTALLATION`
  edits only their own sector; the list is open to any employee. `FILIAL` and `SELF` are treated like `SECTOR` until filiais exist.
- [ ] Add the sector service needed for routing, and define
  hierarchy within this installation. The scaffolding's undefined `Integer
  hierarchy` was dropped rather than carried: escalation order, reporting tree
  and filial membership are different answers and the column stated none of them.
- [x] Add account persistence with normalized unique email, password hash,
  enabled status, timestamps, and optimistic locking (`version`, matched and
  incremented on update).
- [x] Add migrations for sectors and the ticket relationships: `sector`,
  `category`, `ticket`, `ticket_event`, `conversation`, `message` and
  `attachment`, all in the Drizzle baseline.

## 4. Consumer complaint submission and tracking

- [x] Model complaint categories and the fields intake collects. `Category` is
  an administrator-maintained row carrying `defaultSectorId` and
  `defaultPriority`, so an arriving chamado can be graded and routed from the
  category the consumer chose; `ticket.category_id` is required. Both defaults
  are suggestions for staff to apply — no service applies them yet.
- [x] Implement the submission endpoint (`POST /api/tickets`) for anonymous and
  authenticated consumers, idempotent through `Idempotency-Key`, with the
  `SUBMITTED` event and a notification written in the same transaction.
- [ ] Decide whether intake routes automatically from the category or a human
  confirms; today a new chamado stays unrouted and unassigned.
- [ ] Decide what `GET /api/tickets/{id}/events` shows a consumer. The event
  `note` is returned to consumers as written, with no internal/public
  distinction, so a staff note recorded later would be readable by them.
- [ ] Add a notification type for submission. The confirmation notification
  reuses `STATUS_CHANGED` because none of the existing types covers a chamado
  being received.
- [x] Model attachments as rows rather than the scaffolding's bare string lists.
  `attachment` carries filename, content type, size, SHA-256 and a `storage_key`,
  and the database enforces that each belongs to exactly one owner, a ticket or
  a message.
- [x] Implement attachment storage on local disk, with upload/list/download contracts for ticket and message
  files, type recognition from content, filename sanitising, per-file and
  per-chamado limits under a ticket row lock, and read access through
  `canReadTicket` (owner, assignee, or `TICKET_VIEW_ALL` within scope).
- [x] Add the S3-compatible store behind
  `STORAGE_TYPE=s3`, MinIO in Compose under the `s3` profile, and a
  contract test both adapters pass (the S3 run needs `TEST_S3_ENDPOINT`).
- [x] Upload directly to storage through presigned URLs signed for the key,
  content type and exact size, with a confirmation step that checks size and
  recognises the type from the first bytes, per-chamado reservations under a
  row lock, a per-account rate limit on upload URLs, and download redirects to
  short-lived URLs. The local store imitates presigned URLs through signed API
  routes, so clients follow one flow.
- [x] Sweep stored objects nobody confirmed: expired reservations and their
  objects are deleted by a background job, which also hashes confirmed files.
- [ ] Run the S3 path against Cloudflare R2 and AWS, and write the bucket CORS
  rule the frontend needs. Only MinIO has been exercised.
- [ ] Decide on bucket encryption, versioning or object lock, and retention.
- [ ] Decide whether attachments can be deleted or withdrawn, by whom, and
  whether a deleted file leaves a trace in the andamento. Nothing deletes one.
- [ ] Confirm the attachment limits and accepted types. The shipped defaults
  (10MB a file; 20 files and 50MB a chamado; JPEG, PNG, WebP, PDF) are
  placeholders, not agreed rules. Decide whether video or audio is needed.
- [ ] Decide whether a consumer may add files to the chamado after intake or
  only at submission; today they may while it is open. Decide whether message
  files may be added at any time after the message was sent.
- [ ] Decide whether a consumer may read files in the `MEDIATION` conversation
  and whether some staff files are internal-only. Today, reading the chamado
  means reading every file on it.
- [x] Persist a chamado and its initial state, linked to the consumer that filed
  it — anonymous or identified, since both hold an account — with a `TrackingCode`
  issued to every ticket and unique across them.
- [x] Provide authenticated tracking-code lookup (`GET /api/tickets/by-code/:trackingCode`)
  with the same ownership and staff-scope checks as ticket detail, plus a
  one-step access-key + code lookup UI for anonymous consumers.
- [x] Unauthenticated code-based lookup without a session: decided against
  (2026-12-02). The code signs its anonymous consumer in instead.
- [ ] Provide authenticated “Minhas reclamações”, details, status, and reply APIs
  with ownership checks. List, detail and andamento exist (`GET /api/tickets`,
  `/{id}`, `/{id}/events`); replies do not.
- [ ] Support review-before-submit through a clear submission contract; decide
  whether persistent drafts are needed instead of assuming they are required.

## 5. Company and employee case handling

- [ ] Provide company complaint lists/details and analysis; implement priority
  assignment from the “add prioridade” annotation using agreed rules.
- [ ] Implement routing to the responsible sector and employee assignment;
  expose “Meus atendimentos” with case details and response operations.
- [x] Model the progress history: `ticket_event` is append-only and ordered, and
  covers routing, assignment, replies, status changes and every mediation step.
- [ ] Expose case updates and that history to authorized actors, which needs the
  access rules that do not exist yet.
- [ ] Provide company denúncia lists/details, analysis, sector routing, treatment,
  result recording, and closure, with the separately agreed access rules.
- [x] Implement negotiation, referral to mediation, and the agreed alternative
  resolution path with validated transitions (`POST /api/tickets/{id}/resolution-path`,
  `POST /api/tickets/{id}/mediations`).

## 6. Conversations and messages

- [x] Complete persistence for conversations and messages and their relationship
  to tickets and attachments. `Conversation` replaces the scaffolding's `Session`,
  whose name collided with the Redis security session; a ticket holds at most one
  per `ConversationType`, and each `Message` records its author as a kind plus an
  id because consumers and employees are separate tables.
- [ ] Define conversation participants. They are derived from the ticket — its
  consumer and its assignee — and no membership table was invented ahead of the
  access rules that would use it.
- [x] Provide conversation lists, authorized message history, and send behavior
  for the attendance conversation (`modules/conversations/routes.ts`): the
  consumer, the assignee and holders of `TICKET_ASSIGN` post; anyone who may
  read the chamado reads; each side is notified. Delivery is HTTP polling.
  The `MEDIATION` conversation opens when a mediation is accepted, closes when
  it ends, and reopens for the next one; its mediator may post there.
- [x] Deliver live conversation messages and account notifications over
  authenticated, ticket-authorized WebSockets backed by Redis pub/sub, with
  company-scoped channels separate from auth sessions.
- [ ] Define how sending a message affects case progress. Provisionally, a staff
  reply appends a `REPLIED` event and a consumer message appends nothing; neither
  changes the status. Reading another case's conversation is `404` (tested).

## 7. Mediation, resolution, and satisfaction

- [x] Provide mediator lists/details for available cases and ongoing mediations
  (`GET /api/mediations`, `GET /api/tickets/{id}/mediations`), bounded by
  `readableTicketsCondition`.
- [x] Implement acceptance/start and recorded refusal of mediation, preserving
  the distinction from a mediation ending without agreement.
- [x] Support mediation conversations, agreement recording, formalized results,
  absence-of-agreement recording, and mediation closure (`modules/mediation`).
  Agreements carry the SHA-256 of their terms, which a party echoes to accept,
  and expire at their deadline when read or answered.
- [x] Apply the agreed case outcome after mediation ends: refusal and no
  agreement return the chamado to `IN_SERVICE`; an agreement taking effect
  resolves it (terms as the resolution) and opens the survey (2026-12-02).
  Closing a mediation by itself never resolves it.
- [x] Mediation deadlines (2026-12-02): per-company `responseDays` and
  `agreementAcceptanceDays` (default 10, 1–90, `/api/admin/mediation-settings`).
  A forwarded mediation gets `response_deadline_at`; a sweep
  (`MEDIATION_DEADLINE_SWEEP_INTERVAL_SECONDS`) and a late accept turn it
  `DEADLINE_EXPIRED` and return the chamado to `IN_SERVICE`. An agreement
  proposed without a date gets the acceptance deadline. The web shows countdowns.
- [ ] Unanswered agreements still expire when next read rather than by the sweep;
  `NoAgreementReason.DEADLINE_EXPIRED` with `isAutomatic: true` has no writer yet.
- [ ] Decide whether `COLLABORATOR` is an agreement party. The contracts list it;
  agreements are created needing only `COMPANY` and `CONSUMER`.
- [ ] Persist resolution outcomes and expose satisfaction survey submission
  followed by case closure according to the agreed optionality rules. Submission
  now exists (`GET`/`POST /api/tickets/{id}/satisfaction`), provisionally
  non-blocking; the agreed optionality rule is still open (see Integration follow-up).

## 8. Reports and administration

- [ ] Provide administrator case lists with filters, details, and progress.
- [ ] Implement company and administrator reporting with report selection,
  date ranges, filters, indicators, and exports scoped to the actor's permissions
  within this installation. A dashboard of the core indicators exists
  (`GET /api/reports/dashboard`, scope-bounded; see Integration follow-up);
  report selection and CSV/PDF export are still open.
- [x] Add installation-wide branding settings (UI colors, logo, etc.) managed
  by administrators and exposed through a defined frontend configuration API
  (`GET /api/company/branding`, `GET`/`PATCH /api/admin/branding`, and the
  `Identidade visual` admin screen and theme application in `apps/web`).
- [x] Administration of complaint categories (`/api/admin/categories`) and
  profiles/permissions (`/api/admin/roles`).
- [ ] Implement administration of general settings, service flows, and
  notification configuration after their contracts are defined.
- [ ] Implement notification delivery only for the agreed triggers/channels.
  Background e-mail delivery exists (outbox + queue worker + injected Mailer; see
  Integration follow-up), but the transport is a log stub and the triggers/channels
  are provisional, not the agreed set.

## 9. Optional AI assistance

- [x] Implement the consumer suggestion loop: describe the problem, ask the
  assistant (opt-in), review a moderated suggestion, then apply or discard the
  text and, separately, the suggested category and type before continuing
  (`POST /api/ai/complaint-assist`, `features/ai` in the web app). Works for
  anonymous and identified consumers alike.
- [x] Keep manual submission available: the assistant is off unless
  the company configured a provider, hidden when `GET /api/ai/status` says so, can be turned
  off for the whole registration, and a provider failure (`503`) only shows a
  notice.
- [x] Provider configuration: `disabled` (default), a deterministic `mock`,
  Gemini and OpenAI-compatible endpoints over `fetch`. Free text is redacted
  (CPF, CNPJ, e-mail, phone, card and account numbers, tracking codes) before it
  reaches a remote provider, and prompts carry no names, e-mails, CPFs, tracking
  codes or keys.
- [x] Per-company provider (2026-12-02): each administrator picks OpenAI, Gemini or
  Anthropic, a model, and either the official endpoint or (behind a switch) a custom
  public HTTPS one, and brings the company's own key, sealed with `AI_SECRETS_KEY` and
  never returned. Without settings a company has no AI (or the mock in development);
  the platform pays for nothing (`/api/admin/ai-settings`).
- [ ] Per-company consumer opt-in checkbox with its LGPD note, and the editable
  moderation word list (decided 2026-12-02, not built).
- [x] Staff assistance: an on-demand case summary and toned reply drafts that
  staff insert into the reply field themselves (`POST /api/tickets/:id/ai/summary`,
  `.../ai/reply-draft`), never sent or stored automatically.
- [x] Test acceptance, rejection, moderation, opt-out, provider failure,
  redaction, access, tenancy, CSRF and rate limiting without live model calls
  (`test/ai/`, `test/ai.integration.test.ts`, web tests).
- [ ] Confirm the opt-in/opt-out wording and the moderation rules with the
  product owners: `ai/moderation.ts` is a placeholder word list, and whether
  blocked text may still be filed manually is undecided (today it may).
- [ ] Decide the legal basis and the provider agreement (data processing, region,
  retention) before enabling `gemini` or `openai` with real consumers; record
  whether consent must be stored per chamado.
- [ ] Decide whether AI suggestions should be audited (who asked, when, what was
  applied); nothing about them is persisted today.

## 10. Verify complete flows

- [x] Test the chamado schema against real PostgreSQL: round trips, the andamento
  order, one thread per type, attachments owned by exactly one of ticket or
  message, tracking-code uniqueness and lookup, and the constraints that refuse a
  closed ticket with no timestamp or an event whose actor does not match its kind.
- [x] Test auth anonymous boundaries, CSRF, safe consumer registration, duplicate
  races, failed/disabled logins, Redis session rotation/expiry/logout, credential
  erasure, and permission-based admin route restrictions. Cover access-key
  issuance and reuse, a Gov.br login reaching only a provisioned employee, and
  the pinned `Permission` bit positions and seeded masks.
- [ ] Test anonymous submission → tracking code → reply → resolution → survey/closure.
- [ ] Test authenticated submission and owned-case tracking, including manual
  submission without AI assistance.
- [ ] Test company analysis/priority → sector/employee routing → response → negotiation
  or mediation; separately test denúncia treatment and result recording.
- [ ] Test employee attendance and conversation access against assignment rules.
- [x] Test mediator acceptance, refusal, agreement, no agreement, and closure
  (`test/mediation.integration.test.ts`).
- [ ] Test administrator user deactivation, permission changes, case
  filtering, report exports, and supported settings.
- [ ] Test unauthorized access across users, sectors, tracking codes, messages,
  attachments, and mediation cases; test invalid state transitions and inputs.
- [ ] Verify migrations and persistence round trips for completed features, then
  run `pnpm test` and document the API contracts and remaining limitations.

## Integration follow-up

- [x] Redis queue (with dead letters and retries), topic and cache exist as
  infrastructure in `apps/api/src/lib/redis`, ported from the Java build. Delivery
  is at most once and retries have no backoff (README). Now wired: an in-process
  worker runner (`worker-runner.ts`), the category-list cache, and the notification
  outbox + dispatch worker (below). The topic still has no callers.
- [x] Asynchronous notifications: `notification_outbox` written transactionally
  beside each in-app notification, a poller onto the Redis queue, and a dispatch
  worker that sends via an injected `Mailer` (log or SMTP transport) with retry →
  dead-letter, marking rows SENT/FAILED/SKIPPED. SMTP supports standard relays,
  safe error handling, and transport cleanup. Triggers: status change, new message,
  reassignment, submission.
- [x] Satisfaction survey (`satisfaction_survey`): opened PENDING when a chamado is
  resolved, answered once by its consumer (score 1–5 + optional comment), read via
  `GET /api/tickets/{id}/satisfaction`. **Provisional for the demo:** it does not
  gate closure; settle optionality and the scale before finalising.
- [x] Reports dashboard (`GET /api/reports/dashboard`, `REPORT_VIEW`): optimised
  aggregates — mean first-response time, agreement rate, volume by
  status/type/category/sector/resolution path, and satisfaction — bounded by the
  caller's scope. Export (CSV/PDF) is still open.
- [x] Attachment audit logging (uploaded, downloaded, rejected) and storage errors
  logged as class names only (README, Attachments API).

- [x] Connect frontend company selection to `X-Company` and Gov.br `?company=`; company changes discard frontend caches through a full navigation.
- [ ] Define platform administration separately from each company administrator and clarify the platform’s LGPD role.
- [ ] Reconcile the target branch’s proposed separate EMPLOYEE/MEDIATOR cargos with the current confirmed single-cargo model before changing roles or mediation persistence.
- [x] Align the administration screens' gates with the API's: Categorias,
  Funcionários and Cargos e permissões now need `INSTALLATION_CONFIGURE` in the
  section list, route guards, header link and landing page; Setores keeps
  `SECTOR_MANAGE`. `GET /api/company/sectors` lists every sector to any employee.
  The Setores screen offers Novo only to an `INSTALLATION`-scoped holder and
  Editar/Ativar only on the holder's own sector, matching the API.
- [x] The admin PATCH routes detect an edit made while a form sat open: responses
  carry `version`, the screens send it back, and a mismatch is 409
  `VERSION_CONFLICT`.

## Product decisions, 2026-12-02

Settled by the product owner; each still needs implementing unless marked done.

- **Concurrent admin edits (done):** responses for categories, sectors, employees, roles and
  branding carry `version`; PATCH accepts an optional `version` and answers 409 when it
  no longer matches. Supersedes "the contracts carry no version".
- **Password recovery (done):** e-mail reset link with a single-use hashed token (~30 min),
  sent through the notification outbox; the same answer whether or not the e-mail
  exists; a reset ends every session of the account. No e-mail verification yet.
- **Public tracking (already built):** an unauthenticated page takes the
  anonymous consumer's code and signs them in; for a consumer who has filed, the
  access key *is* the tracking code, so this is the existing `/chave` flow. For an
  identified account the code alone grants nothing.
- **Andamento notes (built):** each staff note is internal by default or marked public
  (`ticket_event.note_public`); consumers always see event kinds and dates, and a note's
  text only when it is public, when they wrote it, when the system wrote it, or when the
  event is addressed to them (resolution, agreement, no agreement, formalised result).
- **Anonymous contact details:** not added; upgrading to an identified account is the
  only path.
- **Agreement in effect (built):** resolves the chamado automatically and opens the
  survey; staff may reopen.
- **Mediation deadlines (built):** per-company settings for the mediation response and
  agreement-acceptance deadlines, default 10 days; expiry marks `DEADLINE_EXPIRED`;
  the UI shows countdowns.
- **Satisfaction survey:** final as built: 1–5 rating plus optional comment, optional,
  never gates closure.
- **"Outra solução" (`OTHER`):** staff write a proposed solution; the consumer
  accepts (the chamado resolves) or refuses (back to `IN_SERVICE`).
- **AI assistance:** opt-in per company; consumers see an unchecked "Usar sugestões de
  IA (opcional)" with an LGPD note that text is anonymised; administrators edit the
  moderation word list.
- **Reports:** add sector/category/type/status filters to the dashboard and export,
  a PDF export of the dashboard, and SLA indicators (on time vs. late) per sector.
- **Tenancy:** logo upload through presigned storage, custom domains resolved from the
  host name, and filiais (branches under a company, each with its own sectors).
