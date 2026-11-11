# Handoff

Where the work stands and what comes next, for whoever (or whichever agent) picks it up. Read
[AGENTS.md](AGENTS.md) for the rules and [TODO.md](TODO.md) for the full backlog; this file is the
short version. Update it when you stop, in the same commit as the work.

Last updated 2026-11-11, at `main` = `0fff5ed` (merge of PR #9).

## State

`main` holds the Node port: the API (`apps/api`), the shared contracts (`packages/contracts`) and the
web app (`apps/web`). The Java tree is gone; everything `main` had in Java after the port began
(PR #5's attachment hardening, the Redis cache and queue) is ported, see PR #9.

A two-sided demo works end to end in the browser: a consumer files a complaint, staff take it and
reply, the consumer answers, staff resolve and close it, and the consumer is notified at each step.

What exists:

- **Companies:** self-signup (`POST /api/companies`), isolation by `company_id` and row-level security.
- **Consumers:** register and login, anonymous access with an access key.
- **Staff sign-in:** Gov.br (never run against the real provider) or, in development only, the
  simulated sign-in (`STAFF_LOGIN_SIMULATION=true`, refused when `NODE_ENV=production`).
- **Chamados:** submission with attachments, list, detail, andamento, notifications.
- **Staff actions:** route, assign, priority, resolve, close, under a **provisional** status order
  `SUBMITTED → (ROUTED) → IN_SERVICE → RESOLVED → CLOSED` agreed only for the demo (TODO.md).
- **Conversation:** the attendance conversation and its messages; the consumer, the assignee and
  holders of `TICKET_ASSIGN` post.
- **Administration:** employees, roles and permissions, categories, sectors.
- **Infrastructure:** attachment audit log; Redis queue, topic and cache in `apps/api/src/lib/redis/`
  with no callers yet.
- **Hidden:** mediation and choosing a resolution path have screens but no API; the web app hides them
  unless built with `VITE_MEDIATION=true`.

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
cookie holds one session. A mediator only sees cases assigned to them, and there is no screen yet to
assign a case to someone else, so an administrator or Gerente takes the case ("Assumir atendimento").

## Next steps (proposed, not agreed)

1. An "assign to" picker for administrators and Gerentes, so a case can go to a specific mediator.
2. The ticket state machine, replacing the provisional order (TODO.md, section on transitions).
3. Mediation: the `resolution-path` route, accept and refuse, agreements; then show the screens.
4. Tracking-code lookup for anonymous consumers: decide what the code is paired with first.
5. The satisfaction survey: settle its scale before modelling it.

## Known open items

- **Setores screen:** offers create and edit to a sector-scoped manager; the API refuses those writes.
- **Admin forms:** the contracts carry no `version`, so a stale form cannot detect a concurrent edit.
- **Ticket events:** the event `note` reaches consumers, with no internal/public split.
- **Notifications:** submission reuses the `STATUS_CHANGED` type.
- **Focus ring:** the theme's ring colour may be too faint on white.
- **Gov.br:** never run against the real provider; the selo (confiability level) is not checked.
- **Undecided product rules:** password recovery, how an anonymous consumer adds contact details.
- **AI support:** an OpenAI-based assistant (case summaries, staff drafts, consumer suggestions) is
  planned only; the LGPD question is open.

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
pnpm --filter @residencia/api test   # 323 passed, 7 skipped (S3 needs MinIO) at 0fff5ed
pnpm --filter @residencia/web test   # 664 passed at 0fff5ed
pnpm typecheck && pnpm lint
pnpm --filter @residencia/api db:check
```
