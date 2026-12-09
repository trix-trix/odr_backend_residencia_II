# The web app behind Caddy, which serves the build and forwards the API paths to API_UPSTREAM
# (host:port), so the browser sees one origin, as the session cookie and CSRF expect.
# Build from the repository root:
#   docker build -f deploy/web.Dockerfile .
FROM node:24-slim AS build
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm turbo run build --filter=@residencia/web...

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
ENV PORT=8080
EXPOSE 8080
