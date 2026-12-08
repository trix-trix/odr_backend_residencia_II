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
- **Etapa 11 (2026-12-07):** auditoria de 16 itens (Lupa) conferida no código. Corrigidos: (1) tabela de atendimentos no celular sem rótulo de coluna → `data-label` + `::before`; (2/16) erros do cadastro e do wizard sem anúncio → `role="alert"`, e o cadastro leva o foco ao primeiro campo inválido; (3) botão "Detalhes" com nome sem o texto visível → `Detalhes: <assunto>` (2.5.3); (5) entre 640 e 1071px a tabela rolava num contêiner interno que o teclado não alcançava → a rolagem passou para a região focável `.staff-table-wrap` (10 setas = 400px no navegador); (6) anexo chamado "Ações da mensagem" → "Anexar arquivo"; (7) `tablist` sem `tabpanel` nem setas na assinatura → botões com `aria-pressed`; (8) botão da sidebar trocava o nome e tinha `aria-expanded` → nome fixo "Menu lateral"; (11) `aside` de staff sem nome → "Barra lateral". Descartados: 10 (`th` em `thead` já tem escopo; a região tem nome), 12 (`tabIndex` só no contêiner com rolagem), 13 (nome completo acessível), 15 (o nome contém o título visível), 9 e 14 (boa prática, não falha AA). Não verificado: 4 (semântica de tabela com `display:block` depende do leitor de tela). Fundo de marca escuro no claro reprovava (1.00 a 2.41:1 no texto direto sobre a página): agora `lightModeBackground` só aplica fundo claro, também em `--portal-background`/`--consumer-background`; caso acrescentado ao `branding-contrast.test.ts` (42 casos; os 5 novos reprovam o código anterior). Navegador com a API real local (`SIMULATED`) e os dados de demonstração: 282 telas (público, consumidor, staff e 8 telas de admin, detalhe, chat, wizard com erros, 3 modais) em 375/768/1280/1920px × claro/escuro, sem falha de contraste nem rolagem horizontal; telas contadas só com pelo menos 6 elementos de texto. Gates: `typecheck`, `lint`, `build`, web 988/988, API 550 (7 pulados). Não vistos: diálogo de assinatura e demais modais de staff, leitor de tela real, alvo de toque e zoom de 200%/400%, e em uma combinação do chat de staff o clique em "Conversa" expirou (a tela renderizou)
- **Etapa 12 (2026-12-07):** removidos `ui/code-block`, `lib/highlighter`, `use-highlighted-code`, `layout-width`, `text-badge` e `shiki` (grep sem referências). Corrigido: no hover o botão primário caía a 4.46:1 (claro) e 3.76:1 (escuro); `index.css` agora afasta a cor da do texto. Detalhes no relatório final abaixo
- **Próxima etapa:** nenhuma; redesign concluído com as ressalvas do relatório final

## Decisões Aprovadas (Imutáveis sem nova aprovação)
- **Branch de trabalho:** `feat/authenticated-area-redesign` (nunca commitar direto em `main`)
- **Breakpoint mobile da Sidebar (Etapa 4):** padrão shadcn — `768px` (`md` / `use-mobile.ts`), drawer mobile em `< 768px` e sidebar desktop em `>= 768px`
- **Direção Visual & Paleta (Etapa 2):** Evolução de *Warm Paper / Civic Ledger* — Light (`#f5f4f0` canvas, `#eeece6` subtle, `#ffffff` elevated, `#576172` `--ink-muted`, `#8c877c` `--border-input`) e Dark (`#12151c` canvas, `#161a23` subtle, `#1c222d` elevated, `#636e84` `--border-input`), 12 tokens `--chart-*` em `:root` e `.dark` (todos `>= 5.0:1`), tokens de motion `/emil-design-eng` (`--ease-out`, `--ease-in-out`, `--ease-drawer`, `--duration-fast/base/overlay`).
- **Política Light/Dark × Branding (Etapa 2):**
  - Chave `localStorage`: `'odr-theme'` (`light | dark | system`, default `'system'`) + script anti-FOUC em `apps/web/index.html`.
  - `backgroundColor` do tenant só aplica no Light Mode e só se for cor clara (AD-015, aprovada em 2026-12-07) (`--background`, `--foreground`, `--brand-light-bg`); em Dark Mode é removido inline e barrado por `.dark .consumer-shell` e `.dark .public-shell`.
  - `primaryColor` no Dark Mode clareia via busca binária sRGB para `>= 4.5:1` contra `#1c222d`; no Light Mode mantém a cor da marca em `--primary` e escurece `--ring` e `--brand-accent-ink` para `>= 4.5:1` contra `#ffffff`; `contrastForegroundFor` usa fallback `#000000` em mid-tones (ex.: `#8b5cf6`, `#ff0000`) garantindo `>= 4.5:1` nos 216 tons da grade 6×6×6.
  - `secondaryColor` no Dark Mode vira superfície tinturada escura (18% da secundária sobre `#1c222d`) com texto `#f2f1ec`.
- **Logo ODR aprovada (Paper):** conceito 03 · Fólio Recíproco (2026-12-07; substitui o 02, aprovado por engano). Fontes em `docs/design/logo/`; no código, `PublicMark` e `public/favicon.svg`; wordmark `ODRCOM` na sidebar
- **Decisão Motion (CSS-first vs lib):** CSS-first, sem biblioteca (Etapa 9)
- **Invariantes técnicos:** TS pinado `~6.0.3`; `@base-ui/react` (`render={}`, sem `asChild`); zero edição em `src/components/ui/*` e `src/hooks/use-mobile.ts`; zero ramificação por `roleCode`/`role.name`; preservar `branding.logoUrl`, `expectedVersion`/`409`, `404` não revelador, `basepath: '/e/<slug>'`, `<a href="/">` para troca de empresa e `public.css`.

## Ajustes pós-redesign (2026-12-07, branch `feat/web-sidebar-dark-logo`)
- **Sidebar:** estrutura e visual do bloco `@reui/c-sidebar-1` (variante `inset`) em `app/app-sidebar.tsx`, com dados da sessão. Substitui as decisões da Etapa 4: o botão "Menu lateral" fica no cabeçalho; conta e Sair ficam no rodapé da sidebar e o tema fica no cabeçalho, ao lado das notificações; a prévia no hover empurra o conteúdo em vez de cobri-lo; abaixo de 768px o drawer é a própria sidebar (o menu mobile antigo saiu). O `shadcn add` não foi rodado: só gravaria o arquivo de demonstração e a dependência `cn`.
- **Logo:** símbolo em duas cores (`--logo-arm`, `--logo-core`), sem o quadrado `--primary`; favicon versionado (`?v=3`).
- **Dark mode igual ao Paper (pedido, PENDENTE):** substitui a paleta escura aprovada na Etapa 2, mas o arquivo "ODRCOM Residência" só tem pranchas de logo, sem tela escura. `.dark` não mudou, fora os tokens da logo.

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
- [x] Etapa 11 — Responsividade + WCAG 2.1 AA
- [x] Etapa 12 — QA Final & Polimento

## Dívidas, Desvios ou Atenções para Próximas Etapas
- **Etapa 4, como ficou:** `app/use-sidebar-state.ts` (só o fixado persiste, em `localStorage` `odr-sidebar`), `Sidebar collapsible="icon"` em `root-layout.tsx`, overlay no hover por CSS em `consumer.css`, `src/test-setup.ts` (stub de `matchMedia`). O menu mobile antigo foi mantido (`< 768px`).
- **Etapa 4, desvios:** não separei `app-sidebar`/`app-header`; o gatilho da sidebar fica nela, não no header; `Ctrl+B` também é capturado (sem efeito) na área pública; sem modo workspace novo (as regras `:has()` de `staff.css` seguem valendo, revisar na Etapa 6).
- **B3 — FECHADO na Etapa 2 em 2026-12-07:** regra — texto, ícone e traço em superfície clara usam `--brand-accent-ink` (`>= 4.5:1` no claro, igual ao `--ring`); preenchimentos (`bg-primary`, `border-primary`, `text-primary-foreground`) continuam em `--primary`; marca padrão inalterada, porque o token `= --primary` em `:root` e `.dark`. Verificação: `grep` de `text-primary` e `fill-primary`, zero fora de `components/ui/` (`ZERO_MATCHES`); `--portal-accent` (`public.css:7`) e `--consumer-accent` (`consumer.css:5`) migrados para `var(--brand-accent-ink)` e bundle CSS confirmado. Etapa 10: combinações de `text-(--brand-accent-ink)` sobre `--accent` tinturado no escuro auditadas e corrigidas.
- **Nota de contraste `--chart-3`:** ajustado de `#463774` para `#5b3b8c` conforme spec aprovada (7.79:1 no canvas).
- **ThemeToggle na UI (Etapa 4):** `ThemeProvider` já está montado com default `'system'`, mas `<ThemeToggle />` entra no `AppHeader` na Etapa 4 (usuários em SO escuro verão `.dark` antes do toggle aparecer até a Etapa 4).
- **Etapa 4:** alinhar `root-layout.tsx` e `root-layout.test.tsx` ao breakpoint padrão shadcn (`768px` / `md`); hover-overlay não pode chamar `setOpen`; fornecer trigger PT-BR e sobrescrever transições `ease-linear`/`transition-all` via `[data-slot='sidebar-*']`.
- **Etapa 9:** ajustar `ui/sheet.tsx` via `[data-slot='sheet-content']` para usar `--ease-drawer` (já que `--ease-in-out` customizado em `:root` afeta `.ease-in-out` do Tailwind) e avaliar supressão de transição durante a troca de tema.
- **Etapa 12:** auditar código/dependências potencialmente ociosas (`shiki`, `ui/code-block`, `app/layout-width.ts`) com grep completo antes de remover qualquer item.

## Relatório Final (2026-12-07)

### Entregue
- Um design system claro/escuro com branding por empresa em toda a área autenticada; logo Fólio Recíproco.
- Consumidor (identificado e anônimo): painel próprio e menu limitado ao permitido. Staff, gerente e admin: dashboards por escopo, relatórios em Recharts, 8 telas de administração.
- Chat ampliado para staff e consumidor (Etapa 6).
- Dependências: nenhuma adicionada em `apps/web/package.json`; `shiki` removida.

### Bateria técnica
`typecheck`, `lint`, `build` verdes; web 988/988 (111 arquivos); API 550 (7 pulados). Baseline da Etapa 1: web 881/881, JS 1,054.78 kB, CSS 276.80 kB. Agora: JS 1,476.74 kB (+40%), CSS 272.92 kB.
Uma execução com `turbo --force` (web e API em paralelo) falhou em 1 teste de `root-layout.test.tsx`; isolado e na suíte web sozinha passou. Intermitente.

### Critérios de conclusão
- [x] Design system único na área autenticada: auditorias das Etapas 7, 10 e 11
- [x] Perfis por permissão/escopo: navegação dos 6 perfis no navegador (anônimo com resposta da API simulada); `role.name` só aparece como texto na tela de cargos
- [x] Sidebar expandida/recolhida/hover/mobile: Etapa 4, `root-layout.test.tsx`; movimento e `prefers-reduced-motion` medidos na Etapa 12 (hover não reconferido agora)
- [x] Gráficos com dados reais: Etapa 5; 6 gráficos em `/relatorios` do gerente
- [ ] Chat completo: layout auditado; envio, anexos, WebSocket e IA só por testes automatizados, não no navegador
- [x] Logo aprovada, com `branding.logoUrl` preservada: Etapa 3
- [x] Skeletons, vazios, erros e toasts: Etapa 8; toast conferido no navegador
- [x] Microinterações: Etapa 9; sidebar 140ms, sheet 200ms, troca de tema sem transição
- [x] Claro/escuro com contraste AA: `branding-contrast.test.ts`, Etapas 10 a 12
- [ ] Responsividade e acessibilidade: 375 a 1920px sem rolagem horizontal; faltam leitor de tela real, alvo de toque, zoom 200%/400% e aparelho físico
- [x] `components/ui` sem edição (só a remoção de `code-block`), `router/` intacto, sem `@ts-ignore`/`eslint-disable`/`.skip` novos
- [x] Modais de staff (assinatura com acordo simulado, setor, categoria, funcionário, cargo): 36 telas, 375 e 1280px, sem corte nem falha de contraste

### Pendências e riscos
- Bundle em um único arquivo acima de 500 kB: dividir por rota.
- `/reclamacoes/nova` abre por URL para staff (só `requireAuth`, fora do menu); não conferi se a API recusa o envio. `router/` não mudou no redesign.
- `prettier --check apps/web/src` aponta 74 arquivos fora do padrão (não é um dos gates).
- CSV, logout em mobile e diálogo de cancelar o wizard não foram exercitados no navegador.
