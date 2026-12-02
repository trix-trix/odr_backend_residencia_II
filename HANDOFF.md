# Handoff

Where the work stands and what comes next, for whoever (or whichever agent) picks it up. Read
[AGENTS.md](AGENTS.md) for the rules and [TODO.md](TODO.md) for the full backlog; this file is the
short version. Update it when you stop, in the same commit as the work.

Last updated 2026-12-02, after the public screens redesign (#39), the audit log screen and the
focus-ring contrast fix.

## State

`main` holds the Node port: the API (`apps/api`), the shared contracts (`packages/contracts`) and the
web app (`apps/web`). The Java tree is gone; everything `main` had in Java after the port began
(PR #5's attachment hardening, the Redis cache and queue) is ported, see PR #9.

A two-sided demo works end to end in the browser: a consumer (or a newly registered company) files a
complaint or report, staff take it and reply, the consumer answers, mediation and agreements can be
conducted and formalised, staff resolve and close the case, the consumer answers the satisfaction
survey, and managers/administrators view reports and branding.

What exists:

- **Companies & branding:** self-signup API (`POST /api/companies`) and web flow ("Cadastrar nova
  empresa" on `/`), isolation by `company_id` and row-level security, plus per-company visual
  branding API (`GET /api/company/branding`, `GET/PATCH /api/admin/branding`) and web theme +
  admin branding editor (PRs #20, #25).
- **Consumers:** register and login, anonymous access with an access key (with UX clarity
  distinguishing access key vs. tracking code, PR #11 / AD-001).
- **Staff sign-in:** Gov.br (never run against the real provider) or, in development only, the
  simulated sign-in (`STAFF_LOGIN_SIMULATION=true`, refused when `NODE_ENV=production`).
- **Chamados:** registration wizard supporting `Reclamação` (`RECLAMACAO`) and `Denúncia`
  (`DENUNCIA`), attachments, list, detail, andamento, authenticated tracking-code lookup
  (`GET /api/tickets/by-code/:trackingCode`, PR #26), direct ticket assignment / assignee picker
  (`GET /api/company/assignees`, PR #13 / AD-002), notifications.
- **Staff actions & UI:** route, assign (self-assignment or directly to a mediator via assignee
  picker), priority, resolution-path, resolve, close, under the ticket state machine in
  `modules/tickets/actions.ts`; refreshed staff UI & dedicated staff reply screen
  (`/atendimentos/$ticketId/responder`, PR #15).
- **Conversation & realtime:** attendance and mediation conversations and their messages; the
  consumer, the assignee, the active mediator (in mediation), and holders of `TICKET_ASSIGN` post.
  Live message and notification delivery via authenticated, company-scoped WebSockets backed by
  Redis pub/sub (`modules/realtime`), with automatic polling fallback.
- **Mediation & agreements:** `resolution-path`, forwarding, accepting and refusing mediations,
  closing them, agreements with SHA-256 hashed terms and per-party acceptance, and no-agreement
  (`modules/mediation`, PR #24). The web app shows mediation by default; `VITE_MEDIATION=false`
  hides it.
- **Surveys & Analytics:** `satisfaction_survey` API (`GET/POST /api/tickets/:id/satisfaction`,
  opened on resolve, non-blocking) and web survey UI (PRs #16, #21); scope-bounded
  `GET /api/reports/dashboard` and web reports dashboard page (PRs #16, #22).
- **Administration:** employees, roles and permissions, categories, sectors (sector writes gated by
  scope, PR #18), branding, and a read-only audit log (`/administracao/auditoria`, over
  `GET /api/admin/audit`) of employee and role changes and report exports.
- **Later additions:** formal ticket state machine with SLA badges and reopening, the `/denunciar`
  intake, anonymous-account upgrade, electronic agreement signatures, CSV report export.
- **AI assistance (optional):** off by default (`AI_PROVIDER=disabled`); supports `mock`, `gemini`
  and `openai` for consumer complaint drafting/categorization/moderation, staff case summaries, and
  toned reply drafts, with LGPD redaction before external calls (`modules/ai`, `src/ai/`).
- **Infrastructure:** attachment audit log; Redis queue draining transactional `notification_outbox`
  e-mails via log or real SMTP transport (`MAIL_TRANSPORT=log|smtp`, PR #23), with optional local
  Mailpit Compose profile (`docker compose --profile mail up -d`); `pnpm compose:env` preserves
  custom `.env` settings and auto-wires Mailpit when running; Redis cache backing
  `GET /api/categories`; Redis topic pub/sub backing live WebSocket streams.

## Run the demo

```sh
docker compose up -d postgres redis
# Optional: local SMTP sink + web UI for notification e-mails
docker compose --profile mail up -d mailpit
pnpm compose:env                                          # preserves custom vars in apps/api/.env
# Add STAFF_LOGIN_SIMULATION=true to apps/api/.env once (kept on subsequent compose:env runs)
pnpm --filter @residencia/api seed:demo                   # idempotent; seeds base + showcase data
pnpm dev
```

Open `http://localhost:5173/e/demo-residencia/` (or `http://localhost:5173/` to enter a company slug
or register a new company).

`seed:demo` populates `demo-residencia` with branding, sectors, categories, four staff accounts, an
identified consumer, an anonymous consumer, and 8 showcase chamados (`DEMO-0001`–`DEMO-0008`)
covering every lifecycle status, conversations, an active mediation with a pending agreement, a
formalised agreement, notifications, and answered/pending satisfaction surveys.

Staff sign in on "Entrar" with a fake CPF from the seed:

| Name | Role | CPF |
| --- | --- | --- |
| Administrador Demo | Administrador | 111.444.777-35 |
| Gerente Demo | Gerente | 123.456.789-09 |
| Mediador Demo Um | Mediador | 390.533.447-05 |
| Mediador Demo Dois | Mediador | 168.995.350-09 |

Identified demo consumer (sign in with email and password on "Entrar"):

| Name | E-mail | Password |
| --- | --- | --- |
| Consumidor Demo | `consumidor@demo.residencia.test` | `SenhaDemo123!` |

Consumers can also register a new account or use "Continuar sem login". Use two browser profiles for
the two sides: one cookie holds one session. A mediator only sees cases assigned to them; an
administrator or Gerente can take the case ("Assumir atendimento") or assign it directly to a
mediator via the assignee picker.

## Next steps (proposed, not agreed)

1. Mediation follow-ups: response deadlines, automatic agreement expiry, whether an effective
   agreement should resolve the chamado (TODO.md, section 7).
2. Unauthenticated tracking-code lookup: decide what the code is paired with before exposing any
   public lookup endpoint.
3. AI follow-ups: settle the legal basis for remote providers and finalize moderation word lists and
   opt-in wording (TODO.md, section 9).
4. Custom domains, filiais, and logo uploads beyond external HTTP(S) branding URLs.
5. Real Gov.br provider integration and confiability level (selo) verification.

## Known open items

- **Admin forms:** the contracts carry no `version`, so a stale form cannot detect a concurrent edit.
- **Ticket events:** the event `note` reaches consumers, with no internal/public split.
- **Notifications:** submission reuses the `STATUS_CHANGED` type.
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
pnpm --filter @residencia/api test
pnpm --filter @residencia/web test -- --run
pnpm build && pnpm typecheck && pnpm lint
pnpm --filter @residencia/api db:check
```
