# apps/web

The React frontend, `@residencia/web`: Vite, React 19, Tailwind 4
(`@tailwindcss/vite`), shadcn components, TanStack Router, Query and Form. The
root [AGENTS.md](../../AGENTS.md) still applies; this file covers only what is
specific to the frontend. Read `package.json` for versions.

## Commands

From the repository root, `pnpm dev` starts the API, `contracts` in watch mode
and this app together. To work on this package alone, use
`pnpm --filter @residencia/web dev|build|typecheck|lint`.

## Conventions

- **Types come from `@residencia/contracts`.** Parse API responses with its Zod
  schemas and use its enums; do not redeclare request, response or enum shapes
  here. The API's `ApiError(message, fieldErrors)` is the error shape.
- **Alias `@/*` maps to `src/*`**, set in `tsconfig.json`, `tsconfig.app.json`
  and `vite.config.ts`. Keep `baseUrl` out of the tsconfig files: only `paths`
  works on every TypeScript version.
- **`src/components/ui` and `src/hooks/use-mobile.ts` are shadcn output.** ESLint
  ignores them on purpose, since they break `react-refresh` and `react-hooks`
  rules, and `shadcn add --overwrite` replaces any local edit. Put app code in
  other folders and wrap, rather than edit, a generated component. The style is
  `base-nova` on Base UI (see `components.json`).
- **TypeScript stays on 6.0.** `typescript-eslint` rejects 7, which makes
  `pnpm lint` fail at startup.
- `src/demo-data.ts` is placeholder data, not a model of the API.

## Talking to the API

Sessions use the `SESSION` cookie (HttpOnly, SameSite=Lax) and every unsafe
request needs a CSRF token from `GET /api/auth/csrf`; see the root README for
the contract. `vite.config.ts` has no dev proxy yet, so the API (port 8080 by
default) is a different origin in development; settle a proxy for `/api` or CORS
with credentials before the first call. Locally the API needs
`SESSION_COOKIE_SECURE=false` over plain HTTP.
