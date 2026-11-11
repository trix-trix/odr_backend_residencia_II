# Plano de implementação do frontend (`apps/web`)

Este arquivo registra o plano e o andamento do frontend. Quem concluir uma onda marca
o estado aqui **no mesmo commit** que a entrega, e só depois de testes, `typecheck` e
`lint` passarem. As regras gerais estão em [../../AGENTS.md](../../AGENTS.md) e
[AGENTS.md](AGENTS.md); este arquivo não as repete.

Legenda: ✅ feita · 🟡 em andamento · ⬜ pendente.

## Decisões já tomadas

- O frontend pode andar à frente da API. Os contratos em `@residencia/contracts` estão
  marcados como "Planned" quando o backend ainda não os implementa.
- Para as rotas que o backend ainda não tem, o frontend conversa com um servidor de
  mock: veja [../../packages/mock-api/PLAN.md](../../packages/mock-api/PLAN.md).
- Nada de gov.br nesta fase. Qualquer menção fica para uma etapa futura.
- O roteador é o **TanStack Router**, em rotas por código. O documento v3.6 ainda cita
  React Router por engano.
- A interface decide por **permissões**, nunca pelo código do cargo (`roleCode`).
- Os contratos não trazem `companyId`: o modelo multiempresa ainda não foi decidido na API.
- O chamado é criado na confirmação (`POST /api/tickets`), que devolve o `trackingCode`.
  Os anexos sobem depois, por URL pré-assinada em três passos; falha de anexo não desfaz
  o registro.
- O rascunho vive em estado local e, para usuário logado, em `PUT /api/drafts/current`
  (tabela própria `ticket_draft`, não um status).
- As mensagens de validação são em português, geradas por `src/lib/validate.ts`.

## Convenções de trabalho

- Cada onda é quebrada em arquivos pequenos, com props, textos e casos de teste
  descritos antes de implementar.
- Verificação, da raiz, um comando por vez:
  `pnpm --filter @residencia/web test`, `... typecheck`, `... lint`.
- Testes de página renderizam o app inteiro em memória
  (`createAppRouter(queryClient, createMemoryHistory(...))`) com `fetch` simulado por URL.
- Não editar `src/components/ui/**` (saída do shadcn).

## Ondas

### Fundação — ✅

Contratos compartilhados, cliente de API (CSRF, sessão expirada), mensagens de erro,
roteador com guardas, layout, telas de acesso (entrar, cadastro, acesso anônimo, chave).
Commits `66c7692`, `9217dd9`, `34cb9af`.

### Registro de reclamação — ✅

Assistente em cinco passos (problema, categoria, detalhes, mídia, revisão), envio
sequencial de anexos, tela de sucesso com o código de acompanhamento, "Minhas
reclamações", detalhe do caso com andamento e anexos, menu e início do usuário logado.
Commit `e03fd69`.

Pendente dentro desta onda: ligar o rascunho do usuário logado ao assistente
(`useDraft`, `useSaveDraft`, `useDiscardDraft` já existem em
`src/features/tickets/queries.ts`).

### W3 — Conversas e notificações — ⬜

Conversa do caso (uma por tipo: `ATTENDANCE`, `MEDIATION`), envio de mensagens com
anexos, central de notificações. Contratos: `conversations.ts`, `notifications.ts`.

### W4 — Ciclo de IA — ⬜

Sugestão de reescrita do relato depois do passo "problema", com moderação e opção de
recusar. O v3.6 prevê guardar o texto original criptografado. Entra como novo passo do
assistente (`REGISTRATION_STEPS` em `registration/state.ts` já comenta o encaixe).
Depende de decidir como a IA entra no produto.

### W5 — Equipe e mediação — ⬜

"Meus atendimentos", resposta, encaminhamento e resolução pelo funcionário; o mediador
aceita ou recusa, conduz e registra o acordo; o gerente supervisiona o setor. Contratos:
`mediation.ts`, `tickets.ts`. A visibilidade por escopo (`SELF`, `SECTOR`,
`INSTALLATION`) vem das permissões.

### W6 — Administração — ⬜

Categorias, setores, cargos e permissões, configuração e identidade visual da empresa.
Contratos: `admin.ts`, `catalog.ts`. Hoje só `catalog` tem cliente (`features/catalog`).

### W7 — Denúncias, pesquisas e relatórios — ⬜

Fluxo de denúncia (`TicketType` `DENUNCIA`), pesquisa de satisfação e de clima,
relatórios, exportação e auditoria. Contratos: `surveys.ts`, `reports.ts`,
`analytics.ts`, `audit.ts`.

## Pendências e riscos

- `GET /api/categories` (categorias públicas para o assistente) é suposição do
  frontend: o documento só define as categorias de administração.
- Os contratos estão à frente da API; `reports.ts` e `mediation.ts` só foram revisados
  por agente e pedem revisão linha a linha.
- Escala da pesquisa de satisfação: o diagrama só define a sequência, então qualquer
  escala seria invenção. Decidir antes de modelar.
- O protótipo do Figma (rota `/demo`, `src/App.tsx`, `src/demo-data.ts`) foi removido;
  continua no histórico do git, a partir do commit `9217dd9`.
- Acompanhamento anônimo por código: o `trackingCode` não é credencial. Definir com
  o que o endpoint de consulta o combina antes de existir.
