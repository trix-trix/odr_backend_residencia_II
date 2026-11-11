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

## Talking to the API

Sessions use the `SESSION` cookie (HttpOnly, SameSite=Lax) and every unsafe
request needs a CSRF token from `GET /api/auth/csrf`; see the root README for
the contract. `vite.config.ts` proxies `/api`, `/oauth2` and `/login/oauth2` to the API
(port 8080 by default). The company lives in the URL: every page is served
under `/e/<slug>/…`. `main.tsx` reads the slug from `window.location.pathname`
(`lib/company.ts`, validated with the contracts' `CompanySlug`) and creates the router
with `basepath: '/e/<slug>'`, so routes, `Link` and `navigate` take paths without it.
Router tests use an in-memory history and no basepath. A plain `<a href>` or
`window.location` that must stay in the company goes through `companyPath()`. Any path
outside `/e/<valid-slug>` renders the company entry screen, which validates the slug
against `GET /api/auth/session` and then navigates with a full page load to
`/e/<slug>/`, discarding cached data. If that session call answers 404 for the slug in
the URL, `CompanyGate` shows "Empresa não encontrada" with the same form. "Trocar
empresa" is a plain link to `/`; the entry screen offers a way back to the company in
`document.referrer`. API calls carry `X-Company` from `selectedCompany()`; Gov.br
navigation carries `?company=`. Nothing is stored in `sessionStorage`. Locally the API needs
`SESSION_COOKIE_SECURE=false` over plain HTTP.
