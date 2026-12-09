# Deploying on Railway

Four services in one Railway project: **Postgres** and **Redis** from Railway's templates, and
**api** and **web** built from this repository with the Dockerfiles here. Only `web` is public.
It serves the React build and forwards `/api`, `/health` and the Gov.br paths to `api`, WebSockets
included, so the browser sees a single origin, as the session cookie and CSRF require.

| File | Purpose |
| --- | --- |
| `api.Dockerfile` | Builds the API; starts it with `node dist/main.js` in `apps/api`. It migrates on start. |
| `web.Dockerfile` | Builds the web app and serves it with Caddy. |
| `Caddyfile` | Static files with the SPA fallback, and the reverse proxy to `API_UPSTREAM`. |
| `api.railway.json`, `web.railway.json` | Railway config as code: builder, Dockerfile, health check. |

Both Dockerfiles build from the repository root (`docker build -f deploy/api.Dockerfile .`).

## Steps

1. **New project → Deploy from GitHub repo**, pick this repository. Railway creates a service from
   it; that one becomes **api**. Then **+ Create → Database → PostgreSQL**, and again for
   **Redis**.
2. **api** service → *Settings*:
   - *Config-as-code → Railway config file*: `/deploy/api.railway.json`.
   - *Networking*: no public domain.
   - Add a **volume** mounted at `/data` (attachments survive redeploys).
   - *Variables*:

     | Variable | Value |
     | --- | --- |
     | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
     | `REDIS_URL` | `${{Redis.REDIS_URL}}` |
     | `SESSION_SECRET` | output of `openssl rand -base64 48` |
     | `HOST` | `::` (listen on the private network) |
     | `PORT` | `8080` |
     | `TRUST_PROXY` | `true` |
     | `PUBLIC_WEB_URL` | `https://<web domain>` (fill in after step 3) |
     | `STORAGE_LOCAL_ROOT` | `/data/attachments` |
     | `AUTH_LOGIN_RATE_LIMIT` | `100` (a classroom shares one IP; the default is 10 per minute) |
     | `AUTH_KEY_RATE_LIMIT`, `AUTH_REGISTER_RATE_LIMIT`, `AUTH_ANONYMOUS_RATE_LIMIT` | `50` |

     `NODE_ENV=production` is set by the image.
3. **+ Create → GitHub repo** again, same repository: this is **web**.
   - *Config-as-code → Railway config file*: `/deploy/web.railway.json`.
   - *Variables*: `API_UPSTREAM` = `api.railway.internal:8080` (use the api service's name if it
     is not `api`).
   - *Networking → Generate domain* (target port 8080). This is the address to open.
   - Put that domain in the api's `PUBLIC_WEB_URL`.
4. Deploy both. The api's health check (`/health`) passes once migrations ran and Postgres and
   Redis answer.
5. **Seed the demo** from your machine (the seed refuses `NODE_ENV=production`, so it does not run
   on Railway). Copy `DATABASE_PUBLIC_URL` from the Postgres service's *Variables*:

   ```sh
   DATABASE_URL='<DATABASE_PUBLIC_URL>' pnpm --filter @residencia/api seed:demo
   ```

6. Open the web domain, choose `demo-residencia`:
   - staff at `/e/demo-residencia/funcionarios`: a printed CPF and `SenhaDemo123!`;
   - consumer at `/e/demo-residencia/entrar`: `consumidor@demo.residencia.test` / `SenhaDemo123!`.

## Notes

- Run one api replica: it migrates on start, and two would race.
- The migration creates the `residencia_app` role, so the database user needs `CREATEROLE` or
  superuser. Railway's `postgres` user is a superuser; some managed databases refuse this.
- E-mail goes to the log (`MAIL_TRANSPORT=log`) and AI assistance is off until configured.
- Caddy trusts the `X-Forwarded-*` headers it receives, because only the platform's edge can reach
  it, and tells the api the visitor used https (`FORWARDED_PROTO`, default `https`), which the
  Secure session cookie needs. For a plain-HTTP local run set `FORWARDED_PROTO=http` on web and
  `SESSION_COOKIE_SECURE=false` on api.
