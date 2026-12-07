# Redesign Área Autenticada — Handoff Log

- **Branch:** `feat/authenticated-area-redesign`
- **Working tree base:** criado a partir de `main` preservando os 14 arquivos de fundação visual já presentes no working tree como baseline aprovado pelo usuário
- **Orquestração:** Modo `/orchestador-pessoal` via `maestri` CLI (`Vellum` = `claude-opus-5-5 max`, `Loom` = `claude-opus-5-5 medium`, `Prism` = `claude-haiku-5-5 high`; cota third-party do `agy` esgotada por ~82h)
- **Baseline Etapa 1 (`@residencia/web`):** `typecheck` ok · `lint` ok · `test` 106/106 (881/881) · `build` ok (`1,054.78 kB` JS / `276.80 kB` CSS)
- **Estado Etapa 2 (`@residencia/web`, gates de 2026-12-07 após a última correção):** `typecheck` ok · `lint` ok · `test` 109/109 arquivos e 927/927 testes (+46) · `build` ok (3750 módulos; `1,081.35 kB` JS / `281.51 kB` CSS) · `ui/*` e `use-mobile.ts` 100% intocados · 0 `@ts-ignore`/`eslint-disable`/`.skip` · **B1, B2 e B3 FECHADOS**
- **Última etapa concluída:** Etapa 4 (2026-12-07): `typecheck`, `lint`, `build`, 109/109 arquivos e 931/931 testes; conferida no navegador (1280px e 375px, claro e escuro, API simulada)
- **Etapas 3 e 5 (2026-12-07):** `typecheck`, `lint`, `build`, 110/110 arquivos e 942/942 testes; conferidas no navegador (1280px e 375px, claro e escuro, API simulada)
- **Etapa 6 (2026-12-07):** `typecheck`, `lint`, `build`, 110/110 arquivos e 942/942 testes; conferida no navegador (375px a 1920px, API simulada). Com a aba Conversa aberta o cabeçalho do caso fica compacto; mensagens no atendimento do staff em 1440×900 passaram de 189px para 351px; no consumidor desktop o campo de escrever fica visível sem rolar. Corrigidas as abas sobrepostas no celular
- **Etapa 7 (2026-12-07):** `typecheck`, `lint`, `build`, web 942/942 e API 550 (7 pulados); revisão visual de 15 telas (375px e 1280px, claro e escuro, API simulada). Corrigidos: contraste do badge de notificações no escuro, `·` órfão no `MetaLine`, borda dupla no assistente de IA e sombra na coluna fixa da tabela de atendimentos. Junto: marca padrão neutra (era azul) e `ThemeToggle` nas telas públicas. Não vistos: modais, passos seguintes do wizard, estados vazio/erro (Etapa 8)
- **Etapa 8 (2026-12-07):** carregamento, vazio e erro já estavam cobertos pelas telas; faltava o sucesso no CRUD administrativo (setores, categorias, funcionários, cargos), agora com `notify.success`. `typecheck`, `lint`, `build`, 942/942. Toast não conferido no navegador
- **Etapa 9 (2026-12-07):** CSS-first, sem biblioteca: `--ease-drawer` no sheet, `--ease-out` na sidebar, sidebar coberta pelo `prefers-reduced-motion`, transições suspensas na troca de tema. O botão já tinha resposta ao toque. `typecheck`, `lint`, `build`, testes verdes. Movimento não conferido no navegador
- **Etapa 10 (2026-12-07):** matriz marca padrão + `#f59e0b`, `#8b5cf6`, `#ff0000`, `#1e3a8a`, `#fef9c3` (sozinhas, com secundária/fundo `#fef9c3` e com secundária `#1e3a8a`) × claro/escuro. Reprovado e corrigido: (1) `--brand-accent-ink`/`--ring` eram calculados só contra `#ffffff`/`#1c222d`, mas a marca aparece sobre canvas, sidebar, `bg-primary/10`, `--consumer-tint`, `--portal-tint` e `--accent` (no código anterior, 22 dos 32 casos tinham algum par abaixo de 4.5:1, inclusive `text-(--brand-accent-ink)` sobre `--accent` tinturado no escuro); agora `applyBrandingTheme` busca o tom contra todas essas superfícies (4.6:1, folga para a mistura oklab do Tailwind) e, no escuro, `--ring` = `--brand-accent-ink` (antes `= --primary`); (2) `--accent-foreground` claro era 75% da marca e falhava com âmbar: virou `var(--brand-accent-ink)` (marca padrão inalterada); (3) "Tentar de novo" do `QueryError` herdava o vermelho do alerta e ficava em 3.86:1 no escuro: agora `text-foreground`. Teste `features/branding/branding-contrast.test.ts` (32 casos) resolve os tokens do `index.css` sob o branding aplicado e exige 4.5:1 em texto (inclui os 8 `--status-*`) e 3:1 em foco e borda de campo; reprova o código anterior em 22/32. (4) badge "Atrasado" (`SlaBadge`, variante `destructive` do shadcn) dava 3.98:1 no escuro: agora usa `--status-danger-*`. Navegador (Vite + API simulada pelo Playwright, 1280px): contraste medido em todo texto visível contra o fundo composto, nas 32 combinações, em `/` público, `/` e `/reclamacoes` do consumidor e `/atendimentos`, `/administracao` e `/relatorios` do staff; zero reprovações depois das correções (3 e 4 vieram daí). Gates: `typecheck`, `lint`, `build`, web 976/976, API 550 (7 pulados). Não vistos: modais, detalhe do chamado, chat, wizard, fundo da marca escuro no claro e foco medido no navegador (só no teste)
- **Próxima etapa:** Etapa 11 (responsividade + WCAG 2.1 AA)

## Decisões Aprovadas (Imutáveis sem nova aprovação)
- **Branch de trabalho:** `feat/authenticated-area-redesign` (nunca commitar direto em `main`)
- **Breakpoint mobile da Sidebar (Etapa 4):** padrão shadcn — `768px` (`md` / `use-mobile.ts`), drawer mobile em `< 768px` e sidebar desktop em `>= 768px`
- **Direção Visual & Paleta (Etapa 2):** Evolução de *Warm Paper / Civic Ledger* — Light (`#f5f4f0` canvas, `#eeece6` subtle, `#ffffff` elevated, `#576172` `--ink-muted`, `#8c877c` `--border-input`) e Dark (`#12151c` canvas, `#161a23` subtle, `#1c222d` elevated, `#636e84` `--border-input`), 12 tokens `--chart-*` em `:root` e `.dark` (todos `>= 5.0:1`), tokens de motion `/emil-design-eng` (`--ease-out`, `--ease-in-out`, `--ease-drawer`, `--duration-fast/base/overlay`).
- **Política Light/Dark × Branding (Etapa 2):**
  - Chave `localStorage`: `'odr-theme'` (`light | dark | system`, default `'system'`) + script anti-FOUC em `apps/web/index.html`.
  - `backgroundColor` do tenant só aplica no Light Mode (`--background`, `--foreground`, `--brand-light-bg`); em Dark Mode é removido inline e barrado por `.dark .consumer-shell` e `.dark .public-shell`.
  - `primaryColor` no Dark Mode clareia via busca binária sRGB para `>= 4.5:1` contra `#1c222d`; no Light Mode mantém a cor da marca em `--primary` e escurece `--ring` e `--brand-accent-ink` para `>= 4.5:1` contra `#ffffff`; `contrastForegroundFor` usa fallback `#000000` em mid-tones (ex.: `#8b5cf6`, `#ff0000`) garantindo `>= 4.5:1` nos 216 tons da grade 6×6×6.
  - `secondaryColor` no Dark Mode vira superfície tinturada escura (18% da secundária sobre `#1c222d`) com texto `#f2f1ec`.
- **Logo ODR aprovada (Paper):** conceito 03 · Fólio Recíproco (2026-12-07; substitui o 02, aprovado por engano). Fontes em `docs/design/logo/`; no código, `PublicMark` e `public/favicon.svg`; wordmark `ODRCOM` na sidebar
- **Decisão Motion (CSS-first vs lib):** CSS-first, sem biblioteca (Etapa 9)
- **Invariantes técnicos:** TS pinado `~6.0.3`; `@base-ui/react` (`render={}`, sem `asChild`); zero edição em `src/components/ui/*` e `src/hooks/use-mobile.ts`; zero ramificação por `roleCode`/`role.name`; preservar `branding.logoUrl`, `expectedVersion`/`409`, `404` não revelador, `basepath: '/e/<slug>'`, `<a href="/">` para troca de empresa e `public.css`.

## Tokens & Wrappers Compartilhados Criados (Etapa 2)
- `apps/web/index.html`: script síncrono anti-FOUC (`odr-theme` → `.dark` + `colorScheme`).
- `apps/web/src/index.css`: tokens Light/Dark completos, 12 `--chart-*` no `.dark`, `--brand-accent-ink` (consumido por texto, ícone e traço da marca — 23 `text-primary` e 2 `fill-primary` migrados, mais `root-layout.test.tsx` — e pelas variáveis `--portal-accent` em `public.css:7` e `--consumer-accent` em `consumer.css:5`), `--border-input`, `--shadow-subtle`/`--shadow-overlay`, tokens de motion e `[data-slot='toast']` no `prefers-reduced-motion`.
- `apps/web/src/consumer.css` & `apps/web/src/public.css`: guardas `.dark .consumer-shell` e `.dark .public-shell`; `.public-platform` redefine `--brand-accent-ink: var(--brand-primary)`; `--portal-accent` (`public.css:7`) e `--consumer-accent` (`consumer.css:5`) apontam para `var(--brand-accent-ink)` (evita `3.23:1` em texto âmbar).
- Migração mecânica B3 (13 arquivos `.tsx` + `root-layout.test.tsx`): todas as 23 ocorrências de `text-primary` (sem `-foreground`) e 2 de `fill-primary` fora de `components/ui/` migradas para `text-(--brand-accent-ink)` e `fill-(--brand-accent-ink)`, mantendo `bg-primary`, `border-primary` e `text-primary-foreground` em `--primary`.
- `apps/web/src/components/theme/`: `theme-context.ts` (`useTheme`, `THEME_STORAGE_KEY`), `theme-provider.tsx` (`ThemeProvider`), `theme-toggle.tsx` (`ThemeToggle` Base UI `render={}`), + testes.
- `apps/web/src/features/branding/`: `apply-branding.ts`, `company-branding-effect.tsx`, `apply-branding.test.ts` (17 testes cobrindo 3 brandings × 2 temas + grade 6×6×6).
- `apps/web/src/components/`: `surface-card.tsx`, `metric-card.tsx`, `page-header.tsx`, `section-header.tsx`, `status-pill.tsx` (8 tons semânticos), `app-toaster.tsx`, `design-system-wrappers.test.tsx` (25 testes).
- `apps/web/src/lib/notify.ts`: helper `notify.success/error/info/warning` sem `eslint-disable`.
- `apps/web/src/main.tsx`: monta `ThemeProvider > TooltipProvider (delay=300) > AppToaster > QueryClientProvider`.

## Status por Etapa
- [x] Etapa 1 — Auditoria & Plano (aprovada)
- [x] Etapa 2 — Design System + Theme/Branding (concluída — Fase A aprovada, Fase B validada)
- [x] Etapa 3 — Logo no Paper + Integração
- [x] Etapa 4 — Shell Global + Sidebar shadcn/ui
- [x] Etapa 5 — Dashboards + Relatórios Recharts
- [x] Etapa 6 — Chat Ampliado (Staff/Admin + Consumidor)
- [x] Etapa 7 — Páginas Operacionais + 8 Telas Admin
- [x] Etapa 8 — Skeletons + Estados Vazio/Erro/Sucesso
- [x] Etapa 9 — Microinterações `/emil-design-eng`
- [x] Etapa 10 — Auditoria Light/Dark × Branding
- [ ] Etapa 11 — Responsividade + WCAG 2.1 AA
- [ ] Etapa 12 — QA Final & Polimento

## Dívidas, Desvios ou Atenções para Próximas Etapas
- **Etapa 4, como ficou:** `app/use-sidebar-state.ts` (só o fixado persiste, em `localStorage` `odr-sidebar`), `Sidebar collapsible="icon"` em `root-layout.tsx`, overlay no hover por CSS em `consumer.css`, `src/test-setup.ts` (stub de `matchMedia`). O menu mobile antigo foi mantido (`< 768px`).
- **Etapa 4, desvios:** não separei `app-sidebar`/`app-header`; o gatilho da sidebar fica nela, não no header; `Ctrl+B` também é capturado (sem efeito) na área pública; sem modo workspace novo (as regras `:has()` de `staff.css` seguem valendo, revisar na Etapa 6).
- **B3 — FECHADO na Etapa 2 em 2026-12-07:** regra — texto, ícone e traço em superfície clara usam `--brand-accent-ink` (`>= 4.5:1` no claro, igual ao `--ring`); preenchimentos (`bg-primary`, `border-primary`, `text-primary-foreground`) continuam em `--primary`; marca padrão inalterada, porque o token `= --primary` em `:root` e `.dark`. Verificação: `grep` de `text-primary` e `fill-primary`, zero fora de `components/ui/` (`ZERO_MATCHES`); `--portal-accent` (`public.css:7`) e `--consumer-accent` (`consumer.css:5`) migrados para `var(--brand-accent-ink)` e bundle CSS confirmado. Etapa 10: combinações de `text-(--brand-accent-ink)` sobre `--accent` tinturado no escuro auditadas e corrigidas.
- **Nota de contraste `--chart-3`:** ajustado de `#463774` para `#5b3b8c` conforme spec aprovada (7.79:1 no canvas).
- **ThemeToggle na UI (Etapa 4):** `ThemeProvider` já está montado com default `'system'`, mas `<ThemeToggle />` entra no `AppHeader` na Etapa 4 (usuários em SO escuro verão `.dark` antes do toggle aparecer até a Etapa 4).
- **Etapa 4:** alinhar `root-layout.tsx` e `root-layout.test.tsx` ao breakpoint padrão shadcn (`768px` / `md`); hover-overlay não pode chamar `setOpen`; fornecer trigger PT-BR e sobrescrever transições `ease-linear`/`transition-all` via `[data-slot='sidebar-*']`.
- **Etapa 9:** ajustar `ui/sheet.tsx` via `[data-slot='sheet-content']` para usar `--ease-drawer` (já que `--ease-in-out` customizado em `:root` afeta `.ease-in-out` do Tailwind) e avaliar supressão de transição durante a troca de tema.
- **Etapa 12:** auditar código/dependências potencialmente ociosas (`shiki`, `ui/code-block`, `app/layout-width.ts`) com grep completo antes de remover qualquer item.
