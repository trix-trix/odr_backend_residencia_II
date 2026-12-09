# The API, for Railway or any container host. Build from the repository root:
#   docker build -f deploy/api.Dockerfile .
FROM node:24-slim
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm turbo run build --filter=@residencia/api...
ENV NODE_ENV=production
WORKDIR /repo/apps/api
EXPOSE 8080
# Migrates on start (DATABASE_MIGRATE_ON_START), so run a single instance.
CMD ["node", "--enable-source-maps", "dist/main.js"]
