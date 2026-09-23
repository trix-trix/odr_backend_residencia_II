# Backend implementation TODO

Based on visual review of all six flows in [userflows.png](userflows.png) and
the current source code. Follow [AGENTS.md](AGENTS.md) for repository guidance.
Unchecked items are planned work, not implemented features. Ordering below is
a proposed dependency sequence, not an agreed MVP. Engineering tasks are derived
from the flows; unspecified product rules are listed as decisions to resolve.

For assignable research/decision cards, see [TRELLO_QUESTIONS.md](TRELLO_QUESTIONS.md).
Track implementation here; record agreed answers and link their follow-up work
from the corresponding question card.

Confirmed: one company per database, with sectors, filiais, and installation
branding. No `companyId` scoping column; if the product becomes a hosted
service the agreed direction is schema-per-tenant.
Confirmed: `Consumer` and `Employee` are separate aggregates, because they
authenticate in unrelated ways. There is no single user table, and roles
describe staff only.
Authentication uses Redis-backed server sessions; Redis will also support
WebSocket signaling later, using separate keys/channels.

## 1. Establish a working baseline

- [x] Honor intentional Company removal, remove obsolete CRUD references, and
  remove `companyId` from sector DTOs. Preserve migration history.
- [x] Compile with the Maven wrapper targeting Java 21 and run context/auth tests
  against PostgreSQL and Redis (verified on the available JDK 26 runtime).
- [ ] Run the suite on JDK 21 as well; this environment currently provides JDK 26.
- [x] Establish database-backed test configuration and verify Flyway migrations
  against PostgreSQL, using an isolated test schema and Redis namespace.
- [ ] Document a verified local startup procedure and required configuration.

## 2. Settle contracts and domain decisions

- [x] Represent reclamação and denúncia as enum values assigned to `Call`:
  `CallType.RECLAMACAO` and `CallType.DENUNCIA` through `Call.type`.
- [ ] Define how `caso`, `atendimento`, mediation, and `Session` relate to `Call`.
  Both call types share the Call model; their differing workflow/access rules
  still need definition. The diagram does not show denúncia submission.
- [x] Define auth roles as rows in `role` with a `Permission` bitmask and an
  `AccessScope`. Roles describe staff only and are seeded as `MEDIATOR`,
  `MANAGER` and `ADMIN`, each with an immutable `RoleCode`; `EMPLOYEE` merged
  into `MEDIATOR`. Consumers reference no role: their capabilities are
  `Consumer.PERMISSIONS`, fixed in code, so no administrator edit can widen
  them. Public signup creates only a consumer.
- [ ] Add a role CRUD surface so administrators can define custom cargos,
  with guards: seeded roles are not deletable, and no edit may leave the
  installation without an enabled `INSTALLATION_CONFIGURE` holder.
- [ ] Enforce `AccessScope` in services, so a Gerente's staff and call
  permissions reach only their own sector.
- [ ] Complete sector membership, per-operation permissions, case ownership,
  and the relationship between `Employee` and `Collaborator`. There is no company
  membership or separate company role in this single-company deployment.
- [ ] Define case states and allowed transitions, including assignment,
  negotiation, mediation referral, resolution, survey, and closure. Clarify
  “outra solução” and what happens to a case after refused/unsuccessful mediation.
- [ ] Confirm whether satisfaction responses are optional and whether an
  unanswered survey can prevent closure; the diagram specifies sequence only.
- [x] Implement email/password registration and login with Redis sessions,
  CSRF protection, session rotation, logout, and current-user/session endpoints.
- [x] Split accounts into `Consumer` and `Employee` aggregates: consumers sign
  in with a password or an access key, employees only through Gov.br and hold
  no password column at all. V4 drops `app_user`.
- [x] Implement anonymous consumer accounts. `POST /api/auth/anonymous` mints a
  consumer whose identity columns are all null, returns an `AccessKey` once and
  signs them in; `POST /api/auth/key` signs them back in. The key is stored as
  an indexed clear selector plus a hashed verifier, so a lost key cannot be
  recovered or reissued.
- [x] Specify what “gov” means: staff sign in through Gov.br OIDC, which
  authenticates but authorizes nothing, since any citizen can hold an account
  there. `GovBrOidcUserService` fails the login unless an `employee` row already
  exists, matched on the verified CPF claim and never on the self-asserted
  email; the subject binds to the row on first login, and authorities always
  come from the employee's role.
- [ ] Run Gov.br login against the real provider and decide whether to require a
  confiability level (selo). It has only been exercised through a mocked OIDC
  user, and no client is configured, so staff cannot sign in at all yet.
- [ ] Implement password recovery and email verification for identified
  consumers. Employees need neither, holding no password.
- [ ] Specify anonymous tracking-code access and reply authorization, and whether
  an anonymous case can later be linked to an account. The anonymous *account*
  now exists; per-case tracking-code rules do not. There is deliberately no code
  recovery: only the key's hash is stored.
- [ ] Let an anonymous consumer attach contact details to stop being anonymous,
  and add access-key rotation and revocation.
- [ ] Confirm AI opt-in/opt-out wording and moderation behavior from the sticky
  note; define the manual path and failure behavior before integrating a model.
- [ ] Define report indicators, filters, export formats, notification triggers
  and channels, and the scope of configurable service flows.

## 3. Identity and sectors

- [x] Replace blanket `/api/**` access with explicit public auth endpoints,
  authenticated defaults, and an ADMIN boundary for `/api/admin/**`.
- [ ] Add explicit anonymous Call submission/tracking routes when implemented;
  authorize individual cases using the agreed tracking-code rules.
- [x] Provision privileged accounts without public role escalation or default
  credentials. Because staff rows must pre-exist a Gov.br login, nothing in the
  running application can create the first administrator:
  `residencia.bootstrap.admin-cpf` provisions one at startup. It only ever
  creates, and never raises an existing employee's role.
- [ ] Implement login and registration abuse controls (throttling, lockout).
- [ ] Support administrator user creation, role/permission assignment, details,
  permission edits, and deactivation; revoke existing sessions when accounts
  are disabled or permissions change (current sessions retain the login snapshot).
- [ ] Complete sector persistence, service, and HTTP contracts needed for routing;
  define hierarchy within this installation.
- [x] Add account persistence with normalized unique email, password hash,
  enabled status, timestamps, and optimistic locking. V2 created `app_user`,
  V3 added `role` and seeded the cargos, and V4 replaced `app_user` with
  `consumer` and `employee`. V4 refuses to run where staff rows exist, because
  `app_user` never stored the CPF they are now matched on.
- [ ] Add migrations for sector membership, sectors, and relationships.

## 4. Consumer complaint submission and tracking

- [ ] Implement complaint categories and submission of problem, category,
  details, and media references for anonymous and authenticated consumers.
- [ ] Define attachment storage, upload/download contracts, validation limits,
  and access checks; the current string lists do not implement media handling.
- [ ] Persist a complaint and its initial state; link authenticated submissions
  to their owner and issue a tracking code for anonymous submissions.
- [ ] Provide anonymous code-based lookup with case details, progress, and replies.
- [ ] Provide authenticated “Minhas reclamações”, details, status, and reply APIs
  with ownership checks.
- [ ] Support review-before-submit through a clear submission contract; decide
  whether persistent drafts are needed instead of assuming they are required.

## 5. Company and employee case handling

- [ ] Provide company complaint lists/details and analysis; implement priority
  assignment from the “add prioridade” annotation using agreed rules.
- [ ] Implement routing to the responsible sector and employee assignment;
  expose “Meus atendimentos” with case details and response operations.
- [ ] Implement case updates and a progress history visible to authorized actors.
- [ ] Provide company denúncia lists/details, analysis, sector routing, treatment,
  result recording, and closure, with the separately agreed access rules.
- [ ] Implement negotiation, referral to mediation, and the agreed alternative
  resolution path with validated transitions.

## 6. Conversations and messages

- [ ] Define case/session participants and message authorship; complete persistence
  for `Session` and `Message` and their relationships to cases and attachments.
- [ ] Provide conversation lists, authorized message history, and send/receive
  behavior for consumers, employees, company participants, and mediators.
- [ ] Decide the delivery mechanism; if using the declared WebSocket dependency,
  authorize subscriptions and publishing as well as HTTP access. Use Redis for
  signaling, with keys/channels separate from auth sessions.
- [ ] Define how sending a message affects case progress; verify participants
  cannot read or modify another case's conversation.

## 7. Mediation, resolution, and satisfaction

- [ ] Provide mediator lists/details for available cases and ongoing mediations.
- [ ] Implement acceptance/start and recorded refusal of mediation, preserving
  the distinction from a mediation ending without agreement.
- [ ] Support mediation conversations, agreement recording, formalized results,
  absence-of-agreement recording, and mediation closure.
- [ ] Apply the agreed case outcome after mediation ends; do not equate closing
  a mediation with resolving its parent case without a defined rule.
- [ ] Persist resolution outcomes and expose satisfaction survey submission
  followed by case closure according to the agreed optionality rules.

## 8. Reports and administration

- [ ] Provide administrator case lists with filters, details, and progress.
- [ ] Implement company and administrator reporting with report selection,
  date ranges, filters, indicators, and exports scoped to the actor's permissions
  within this installation.
- [ ] Add installation-wide branding settings (UI colors, logo, etc.) managed
  by administrators and exposed through a defined frontend configuration API.
- [ ] Implement administration of complaint categories, profiles/permissions,
  general settings, service flows, and notification configuration after their
  contracts are defined.
- [ ] Implement notification delivery only for the agreed triggers/channels.

## 9. Optional AI assistance

- [ ] Implement the logged-in consumer suggestion loop: describe problem,
  receive moderated suggestion, reject/revise or accept and continue to category.
- [ ] Implement the agreed consent/opt-out behavior and keep manual complaint
  submission available when assistance is declined or the provider fails.
- [ ] Configure Google GenAI externally when this feature is enabled; the current
  configuration deliberately disables chat. Define which data may be sent.
- [ ] Test acceptance, rejection, moderation, opt-out, and provider failure without
  requiring live model calls in the normal test suite.

## 10. Verify complete flows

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
- [ ] Test mediator acceptance, refusal, agreement, no agreement, and closure.
- [ ] Test administrator user deactivation, permission changes, case
  filtering, report exports, and supported settings.
- [ ] Test unauthorized access across users, sectors, tracking codes, messages,
  attachments, and mediation cases; test invalid state transitions and inputs.
- [ ] Verify migrations and persistence round trips for completed features, then
  run `./mvnw verify` and document the API contracts and remaining limitations.
