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

### W3 — Conversas e notificações — ✅

Painel de conversa no detalhe do caso (uma conversa por tipo, `ATTENDANCE` e
`MEDIATION`, com alternador quando há mais de uma), lista de mensagens com "Ver mensagens
anteriores", envio de mensagem com anexos, link "Notificações" com contador de não lidas
no menu e a página `/notificacoes`. Contratos: `conversations.ts`, `notifications.ts`.
Código em `src/features/conversations` e `src/features/notifications`.

Suposições desta onda, a confirmar quando a API existir:

- Caminhos (os contratos só definem as formas): `GET /api/tickets/{id}/conversations`,
  `GET` e `POST /api/conversations/{id}/messages`, `GET /api/notifications`,
  `GET /api/notifications/unread-count`, `POST /api/notifications/{id}/read`,
  `POST /api/notifications/read-all`.
- `nextCursor` das mensagens leva às **mais antigas**; a lista é exibida da mais antiga
  para a mais nova.
- Anexo de mensagem: o envio exige o id da mensagem
  (`POST /api/messages/{id}/attachments`), embora `SendMessageRequest` aceite
  `attachmentIds`. O frontend envia a mensagem primeiro e os arquivos depois, e uma falha de
  anexo não desfaz a mensagem. O contrato precisa resolver essa contradição.
- Sem canal ao vivo: mensagens atualizam a cada 15 s e o contador de não lidas a cada 60 s
  (`MESSAGES_POLL_MS`, `UNREAD_POLL_MS`). O canal de WebSocket é uma etapa futura.
- Uma falha de anexo permanece na lista do compositor até o próximo envio, que a descarta
  sem aviso.

### W4 — Ciclo de IA — ⬜

Sugestão de reescrita do relato depois do passo "problema", com moderação e opção de
recusar. O v3.6 prevê guardar o texto original criptografado. Entra como novo passo do
assistente (`REGISTRATION_STEPS` em `registration/state.ts` já comenta o encaixe).
Depende de decidir como a IA entra no produto.

### W5 — Equipe e mediação — ✅

Fila `/atendimentos` ("Meus atendimentos" e, com `TICKET_VIEW_ALL`, "Todos", com filtros de
situação, tipo e busca), fila `/mediacoes`, e, no detalhe do caso, blocos que cada conta vê
conforme as permissões: triagem (prioridade, assumir, encaminhar ao setor), resolução
(caminho, encaminhar à mediação, resolver, encerrar), mediação (aceitar, recusar, encerrar)
e acordo (aceitar ou recusar como consumidor; registrar acordo e ausência de acordo pela
equipe). O menu e a página inicial mostram à equipe só o que as permissões permitem;
"Minhas reclamações" e "Nova reclamação" ficaram só para consumidores. Contratos:
`mediation.ts`, `tickets.ts`. Código em `src/features/mediation` e
`src/features/tickets/components`.

Suposições desta onda, a confirmar quando a API existir:

- Caminhos (os contratos só definem os corpos): ações do chamado em
  `POST /api/tickets/{id}/{route|assign|priority|resolution-path|resolve|close}`, todas
  devolvendo o chamado; mediação em `GET /api/mediations`,
  `GET` e `POST /api/tickets/{id}/mediations`, `POST /api/mediations/{id}/{accept|refuse|close}`;
  acordo em `GET` e `POST /api/tickets/{id}/agreements`,
  `POST /api/agreements/{id}/accept` e `POST /api/tickets/{id}/no-agreement`.
- As filas usam `GET /api/tickets`: "Meus atendimentos" é o filtro `assigneeId` da própria
  conta; o servidor é quem limita pelo escopo.
- A tela não esconde ações pelo estado do chamado, porque a máquina de estados é decisão em
  aberto: o servidor recusa o que for ilegal (`409`) e a tela mostra o erro. Só o chamado
  `CLOSED` perde as ações.
- "Assumir atendimento" atribui o chamado à própria conta. Atribuir a outra pessoa precisa
  da lista de funcionários, que é da onda W6.
- O prazo de aceite de um acordo é o fim do dia escolhido, no fuso do navegador.
- `AgreementParty` tem `COLLABORATOR` e `COMPANY`, cargos do v3.6 que ainda não existem na
  API; só a parte `CONSUMER` responde pela tela.
- Mediação como fase do chamado ou tabela própria segue em aberto (contrato serve aos dois).
- Ao encerrar o caso, a confirmação "Caso encerrado." some, porque a seção passa a mostrar
  "Este caso está encerrado.".
- A prioridade e o setor do bloco de triagem só são lidos quando o bloco monta.

### W6 — Administração — ✅ (sem configuração da empresa)

Painel `/administracao` e, por permissão: categorias (`CATEGORY_MANAGE`), setores
(`SECTOR_MANAGE`), funcionários (`STAFF_VIEW` para ver, `STAFF_MANAGE` para criar, editar e
ativar), cargos e permissões (`STAFF_PERMISSIONS`). O menu e a página inicial mostram a
administração a quem tem ao menos uma dessas permissões. Contratos: `admin.ts`, `catalog.ts`.
Código em `src/features/admin`, `src/features/catalog` e `src/pages/*-admin-page.tsx`.

**Não feito: configuração e identidade visual da empresa** (logo, cores, textos, termos,
canais, prazos). Não há contrato, e o modelo multiempresa (`company`, `company_config`) segue
em aberto: decidir isolamento e cadastro antes de desenhar esta tela.

Suposições desta onda, a confirmar quando a API existir:

- Caminhos (os contratos só definem os corpos): `GET` e `POST /api/admin/employees`,
  `PATCH /api/admin/employees/{id}`, `GET /api/admin/roles`, `PATCH /api/admin/roles/{id}`,
  `PUT /api/admin/roles/{id}/permissions`. Categorias e setores usam os já existentes de
  `features/catalog`.
- A API reserva `/api/admin/` a `INSTALLATION_CONFIGURE`, mas as telas se guardam por
  `CATEGORY_MANAGE`, `STAFF_VIEW` e `STAFF_PERMISSIONS`. Quem tiver só uma dessas receberá
  `403` nos caminhos de `/api/admin/`. Decidir se as rotas seguem a permissão da tela ou se
  as telas passam a exigir `INSTALLATION_CONFIGURE`.
- O CPF só entra na criação do funcionário, vai só com dígitos e nunca é exibido nem
  devolvido. A tela não confere os dígitos verificadores (o contrato só pede 11 dígitos).
- Não há exclusão de cargo nem de categoria no contrato, então a tela só ativa e desativa.
  Cargos do sistema podem ser renomeados.
- O guarda contra deixar a instalação sem quem possa configurá-la é da API; a tela só avisa.
- Editar cargo atualiza a sessão, porque as permissões da própria conta podem mudar.
- Atribuir um chamado a outra pessoa (onda W5) segue pendente: falta uma lista de
  funcionários legível por quem atribui chamados, e `/api/admin/employees` exige
  `INSTALLATION_CONFIGURE`.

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
