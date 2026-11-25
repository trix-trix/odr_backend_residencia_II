# Handoff

Where the work stands and what comes next, for whoever (or whichever agent) picks it up. Read
[AGENTS.md](AGENTS.md) for the rules and [TODO.md](TODO.md) for the full backlog; this file is the
short version. Update it when you stop, in the same commit as the work.

Last updated 2026-11-25, at `main` = `da844a1` (after PRs #11, #13, #15, and #16).

## State

`main` holds the Node port: the API (`apps/api`), the shared contracts (`packages/contracts`) and the
web app (`apps/web`). The Java tree is gone; everything `main` had in Java after the port began
(PR #5's attachment hardening, the Redis cache and queue) is ported, see PR #9.

A two-sided demo works end to end in the browser: a consumer files a complaint, staff take it and
reply, the consumer answers, staff resolve and close it, and the consumer is notified at each step.

What exists:

- **Companies:** self-signup (`POST /api/companies`), isolation by `company_id` and row-level security.
- **Consumers:** register and login, anonymous access with an access key (with UX clarity
  distinguishing access key vs. tracking code, PR #11 / AD-001).
- **Staff sign-in:** Gov.br (never run against the real provider) or, in development only, the
  simulated sign-in (`STAFF_LOGIN_SIMULATION=true`, refused when `NODE_ENV=production`).
- **Chamados:** submission with attachments, list, detail, andamento, direct ticket assignment /
  assignee picker (`GET /api/company/assignees`, PR #13 / AD-002), notifications.
- **Staff actions & UI:** route, assign (self-assignment or directly to a mediator via assignee
  picker), priority, resolve, close, under a **provisional** status order
  `SUBMITTED → (ROUTED) → IN_SERVICE → RESOLVED → CLOSED` agreed only for the demo (TODO.md);
  refreshed staff UI & dedicated staff reply screen (`/atendimentos/$ticketId/responder`, PR #15).
- **Conversation:** the attendance conversation and its messages; the consumer, the assignee and
  holders of `TICKET_ASSIGN` post.
- **Surveys & Analytics:** provisional `satisfaction_survey` API
  (`GET/POST /api/tickets/:id/satisfaction`, opened on resolve, non-blocking) and scope-bounded
  `GET /api/reports/dashboard` analytics (PR #16).
- **Administration:** employees, roles and permissions, categories, sectors.
- **Infrastructure:** attachment audit log; Redis queue draining transactional `notification_outbox`
  e-mails (with log-only mailer stub), Redis cache backing `GET /api/categories`, and Redis topic
  pub/sub (PR #16; only the pub/sub topic still has no callers).
- **Mediation:** the ticket state machine, `resolution-path`, forwarding, accepting and refusing
  mediations, closing them, agreements with hashed terms and per-party acceptance, and no-agreement
  (`modules/mediation`). The web app shows mediation by default; `VITE_MEDIATION=false` hides it.

## Run the demo

```sh
docker compose up -d postgres redis && pnpm compose:env   # rewrites apps/api/.env
# add STAFF_LOGIN_SIMULATION=true to apps/api/.env if compose:env dropped it
pnpm --filter @residencia/api seed:demo                   # idempotent; prints the staff CPFs
pnpm dev
```

Open `http://localhost:5173/e/demo-residencia/`. Staff sign in on "Entrar" with a CPF from the
seed (all fake):

| Name | Role | CPF |
| --- | --- | --- |
| Administrador Demo | Administrador | 111.444.777-35 |
| Gerente Demo | Gerente | 123.456.789-09 |
| Mediador Demo Um | Mediador | 390.533.447-05 |
| Mediador Demo Dois | Mediador | 168.995.350-09 |

Consumers register or use "Continuar sem login". Use two browser profiles for the two sides: one
cookie holds one session. A mediator only sees cases assigned to them; an administrator or Gerente
can take the case ("Assumir atendimento") or assign it directly to a mediator via the assignee picker.

## Next steps (proposed, not agreed)

1. Frontend wiring for the satisfaction survey and reports dashboard.
2. Multi-tenant company branding and configuration (logos, UI colors, terms, custom domains).
3. Real SMTP/SES mailer transport replacing the log-only notification mailer stub.
4. Mediation follow-ups: response deadlines, automatic agreement expiry, whether an effective
   agreement should resolve the chamado (TODO.md, section 7).
5. Tracking-code lookup for anonymous consumers: decide what the code is paired with first.

## Known open items

- **Setores screen:** offers create and edit to a sector-scoped manager; the API refuses those writes.
- **Admin forms:** the contracts carry no `version`, so a stale form cannot detect a concurrent edit.
- **Ticket events:** the event `note` reaches consumers, with no internal/public split.
- **Notifications:** submission reuses the `STATUS_CHANGED` type.
- **Focus ring:** the theme's ring colour may be too faint on white.
- **Gov.br:** never run against the real provider; the selo (confiability level) is not checked.
- **Undecided product rules:** password recovery, how an anonymous consumer adds contact details.
- **AI support:** optional assistance exists (consumer suggestions, staff summaries and toned
  drafts; `mock`, `gemini` or `openai`, off by default; see the README). The moderation word list
  and the opt-in wording are placeholders, and the legal basis for a remote provider is open.

## Working notes for agents

- Never run two backend test suites at once: they share the `residencia_test` database.
- Don't run `pnpm build` or `pnpm --filter @residencia/contracts build` while `pnpm dev` runs: the
  build empties `packages/contracts/dist` and the API's watcher crashes on the gap. If it happens,
  `touch apps/api/src/main.ts` once `dist` is back.
- Format only the files you changed, by name. `prettier --check apps/web` already fails on about 70
  files nobody has touched; that is pre-existing.
- Commit after each verified step.

## Checks

```sh
pnpm --filter @residencia/api test   # unit suite: 106 passed, 7 skipped (S3 needs MinIO); full integration runs in CI
pnpm --filter @residencia/web test   # 685 passed across 83 files
pnpm typecheck && pnpm lint
pnpm --filter @residencia/api db:check
```
