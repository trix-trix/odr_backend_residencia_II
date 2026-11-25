# Plano: `@residencia/mock-api`

> [!NOTE]
> O pacote `@residencia/mock-api` nunca foi implementado porque `apps/web` passou a rodar
> diretamente contra `apps/api` (`pnpm dev` com `STAFF_LOGIN_SIMULATION=true`). Este
> documento é mantido apenas como especificação histórica não implementada.

Um servidor HTTP de mock, em um novo pacote `packages/mock-api`, que responde com
dados fictícios o que o frontend espera da API e que hoje não existe. Ele deixa o
`apps/web` evoluir à frente do backend. **Este arquivo é a especificação para o agente
que vai implementar o pacote.** Nada foi criado ainda além deste arquivo.

## Objetivo e limites

- Reproduzir o comportamento HTTP descrito em [../../README.md](../../README.md) e nos
  contratos de `@residencia/contracts`: sessão por cookie `SESSION`, CSRF no cabeçalho
  `X-CSRF-TOKEN`, códigos de status e o formato de erro `ApiError`.
- **Não é a API.** Não pode virar substituto do backend nem ser usado em produção. Nenhum
  segredo, nenhum banco real, nenhum código de `apps/api` importado.
- Os dados são fictícios, em português, sem pessoas nem empresas reais.
- O mock não decide regras de produto em aberto. Onde o produto não decidiu (veja
  "Pontos em aberto"), siga o contrato; se o contrato calar, registre a escolha no
  README do pacote como "suposição do mock".

## Regra de ouro: os contratos são a fonte

Toda resposta do mock é construída e **validada com os schemas Zod de
`@residencia/contracts`** antes de sair (`Schema.parse` na resposta), e toda requisição
é validada com o schema de requisição correspondente. Se um schema mudar, o mock deve
quebrar no typecheck ou no teste, não divergir em silêncio. Não redeclarar tipos,
enums ou formatos de erro no pacote.

## Forma do pacote

- Nome `@residencia/mock-api`, `private: true`, ESM, mesma configuração de TypeScript
  dos outros pacotes (`@residencia/tsconfig`), sem enum e sem propriedades de parâmetro
  no construtor (`erasableSyntaxOnly`), importações relativas sem extensão.
- Servidor com **Fastify 5** e `fastify-type-provider-zod`, como a API real, para os
  contratos servirem de schema de rota. Não introduzir outro framework.
- Estrutura sugerida:
  - `src/main.ts`: lê a porta, monta e escuta.
  - `src/app.ts`: `buildMockApp()` devolve a instância (os testes usam `app.inject`).
  - `src/config.ts`: variáveis de ambiente lidas em um só lugar e validadas com Zod
    (`MOCK_API_PORT`, padrão `8081`; `MOCK_API_LATENCY_MS`, padrão `0`).
  - `src/state/`: o armazenamento em memória e a função `resetState()`.
  - `src/seed/`: os dados iniciais, um arquivo por assunto (contas, categorias, setores,
    chamados, eventos, conversas, notificações, pesquisas).
  - `src/routes/<assunto>.ts`: um módulo de rotas por assunto, como em `apps/api/src/modules`.
  - `src/plugins/`: sessão, CSRF, erros, latência e falhas simuladas.
  - `test/`: testes em Vitest.
- Scripts: `dev` (`tsx watch src/main.ts`), `start`, `build` (`tsdown`), `typecheck`,
  `lint`, `test`. Ligar ao Turborepo sem mudar as tarefas existentes. O `.prettierrc`
  e o ESLint da raiz valem; o formato é o dos demais pacotes.
- Estado só em memória, reiniciado a cada subida. `POST /__mock/reset` (somente neste
  servidor) restaura o seed, para os testes e para quem quiser recomeçar a demonstração.

## Como o frontend usa o mock

O `apps/web/vite.config.ts` já aceita `VITE_API_PROXY_TARGET`. Para desenvolver contra o
mock: subir o mock na porta 8081 e rodar o web com
`VITE_API_PROXY_TARGET=http://localhost:8081`. O mesmo mecanismo de proxy mantém o
cookie e o CSRF numa origem só. Entregar também um script de raiz `pnpm dev:mock` que
sobe o mock e o web juntos (sem mexer no `pnpm dev`, que sobe a API real).

## Comportamentos transversais

1. **Sessão.** Cookie `SESSION` (HttpOnly, SameSite=Lax, sem `Secure` por ser HTTP local),
   guardada em memória. Login troca o id da sessão e descarta o CSRF antigo.
2. **CSRF.** `GET /api/auth/csrf` devolve `{ headerName: 'X-CSRF-TOKEN', token }`. Toda
   requisição insegura (POST, PUT, PATCH, DELETE) sem o token correto responde `403`.
   A verificação vem antes da autenticação.
3. **Autenticação.** Toda rota exige sessão, salvo as públicas listadas abaixo; caminho
   desconhecido sem sessão responde `401`, para o visitante não descobrir o que existe.
4. **Permissões.** `/api/admin/**` exige a permissão `INSTALLATION_CONFIGURE`; cada rota
   declara a permissão que exige. Decida por permissão, nunca pelo código do cargo.
5. **Escopo.** Leitura de chamado respeita `SELF`, `SECTOR` e `INSTALLATION`. Um recurso
   que o chamador não pode ler responde `404`, igual a um inexistente.
6. **Erros.** Sempre o formato `ApiError` do contrato (mensagem, `fieldErrors` e, quando
   o contrato tiver, `code`, `correlationId`, `retryable`, `retryAfterSeconds`).
   Validação `400`, credencial `401`, negado ou CSRF `403`, inexistente `404`, conflito
   `409`, tamanho `413`, tipo `415`. Use os valores de `ErrorCode` do contrato.
7. **Latência e falhas simuladas.** `MOCK_API_LATENCY_MS` atrasa todas as respostas.
   Cabeçalho `X-Mock-Fail: <status>[:<código>]` em uma requisição força aquela falha,
   para o frontend exercitar os estados de erro (503, 429 com `Retry-After`, 500).
8. **Paginação.** `PageQuery`/`pageOf` e `CursorQuery`/`cursorPageOf` de `common.ts`.
9. **Idempotência.** `Idempotency-Key` (`IDEMPOTENCY_HEADER_NAME`) em `POST /api/tickets`:
   a mesma chave devolve o mesmo resultado sem criar outro chamado.

## Rotas

### Já usadas pelo frontend (prioridade 1)

Estas são as chamadas que existem hoje em `apps/web/src/features/*/api.ts`. O contrato
de cada uma está no arquivo indicado de `packages/contracts/src`.

| Método e caminho | Contrato | Observações |
| --- | --- | --- |
| `GET /api/auth/session` | `auth.ts` | pública; não cria sessão |
| `GET /api/auth/csrf` | `auth.ts` | pública; cria sessão se preciso |
| `GET /api/auth/me` | `auth.ts` | exige login |
| `POST /api/auth/register` | `auth.ts` | cria consumidor identificado; e-mail repetido `409` |
| `POST /api/auth/login` | `auth.ts` | e-mail e senha; falha `401` |
| `POST /api/auth/anonymous` | `auth.ts` | devolve a chave de acesso **uma vez** |
| `POST /api/auth/key` | `auth.ts` | chave malformada, desconhecida ou errada: mesma resposta `401` |
| `POST /api/auth/logout` | `auth.ts` | exige CSRF |
| `GET /api/categories` | `catalog.ts` | só as ativas; é suposição do frontend, registrar |
| `GET/POST /api/admin/categories`, `PUT/PATCH/DELETE /api/admin/categories/{id}` | `catalog.ts` | `INSTALLATION_CONFIGURE` |
| `GET/POST /api/company/sectors`, `/api/company/sectors/{id}` | `catalog.ts` | conferir o método de cada operação em `features/catalog/api.ts` |
| `POST /api/tickets` | `tickets.ts` | devolve `SubmitTicketResponse` com `trackingCode` |
| `GET /api/tickets` | `tickets.ts` | `TicketListQuery`, devolve `TicketPage`; só os do chamador |
| `GET /api/tickets/{id}` | `tickets.ts` | `404` se não puder ler |
| `GET /api/tickets/{id}/events` | `tickets.ts` | array puro de eventos |
| `GET/PUT/DELETE /api/drafts/current` | `tickets.ts` | `404` quando não há rascunho |
| `POST /api/tickets/{id}/attachments` | `attachments.ts` | devolve URL pré-assinada de envio |
| `POST /api/messages/{id}/attachments` | `attachments.ts` | idem, para mensagem |
| `POST /api/attachments/{id}/complete` | `attachments.ts` | confirma o envio |
| `GET /api/tickets/{id}/attachments`, `GET /api/messages/{id}/attachments` | `attachments.ts` | lista |
| `GET /api/attachments/{id}` | `attachments.ts` | metadados |
| `GET /api/attachments/{id}/content` | `attachments.ts` | **redireciona** para uma URL curta de download |
| `GET /api/tickets/{id}/conversations` | `conversations.ts` | `ConversationList`; caminho é suposição do frontend (onda W3) |
| `GET /api/conversations/{id}/messages` | `conversations.ts` | `MessagePage` por cursor; `nextCursor` leva às mais **antigas** (suposição); `cursor` e `pageSize` |
| `POST /api/conversations/{id}/messages` | `conversations.ts` | `SendMessageRequest` só com `content` (anexos sobem depois, pela rota de mensagem); `Idempotency-Key`; conversa encerrada → `409` |
| `GET /api/notifications` | `notifications.ts` | `NotificationQuery` (`page`, `pageSize`, `unread`), devolve `NotificationPage` |
| `GET /api/notifications/unread-count` | `notifications.ts` | `UnreadCountResponse` |
| `POST /api/notifications/{id}/read` | `notifications.ts` | devolve a `NotificationResponse` com `readAt` |
| `POST /api/notifications/read-all` | `notifications.ts` | `204` |
| `POST /api/tickets/{id}/route` | `tickets.ts` | `RouteTicketRequest`; devolve o `TicketResponse`; `TICKET_ASSIGN`; gera evento `ROUTED` (onda W5, caminho é suposição) |
| `POST /api/tickets/{id}/assign` | `tickets.ts` | `AssignTicketRequest`; `TICKET_RESPOND` ou `TICKET_ASSIGN`; evento `ASSIGNED` |
| `POST /api/tickets/{id}/priority` | `tickets.ts` | `PrioritizeTicketRequest`; `TICKET_PRIORITIZE`; evento `PRIORITISED` |
| `POST /api/tickets/{id}/resolution-path` | `tickets.ts` | `ChooseResolutionPathRequest`; `TICKET_RESPOND`; evento `RESOLUTION_PATH_CHOSEN` |
| `POST /api/tickets/{id}/resolve` | `tickets.ts` | `ResolveTicketRequest`; `TICKET_RESPOND`; evento `RESOLVED`; já encerrado → `409` |
| `POST /api/tickets/{id}/close` | `tickets.ts` | `CloseTicketRequest`; `TICKET_CLOSE`; evento `CLOSED`; já encerrado → `409` |
| `GET /api/mediations` | `mediation.ts` | `MediationListQuery` (`page`, `pageSize`, `status`), devolve `MediationPage`; `MEDIATION_CONDUCT` |
| `GET /api/tickets/{id}/mediations` | `mediation.ts` | `MediationList`; qualquer um que possa ler o chamado |
| `POST /api/tickets/{id}/mediations` | `mediation.ts` | `ForwardToMediationRequest`; `TICKET_RESPOND`; cria com status `FORWARDED` |
| `POST /api/mediations/{id}/accept` | `mediation.ts` | `MEDIATION_CONDUCT`; só de `FORWARDED`, vai para `IN_PROGRESS` (evento `MEDIATION_ACCEPTED`) |
| `POST /api/mediations/{id}/refuse` | `mediation.ts` | `RefuseMediationRequest`; só de `FORWARDED`; `REFUSED` (evento `MEDIATION_REFUSED`) |
| `POST /api/mediations/{id}/close` | `mediation.ts` | `CloseMediationRequest` (`AGREEMENT` ou `NO_AGREEMENT`); `CLOSED` |
| `GET /api/tickets/{id}/agreements` | `mediation.ts` | lista de `AgreementResponse` |
| `POST /api/tickets/{id}/agreements` | `mediation.ts` | `CreateAgreementRequest`; `MEDIATION_FORMALIZE`; calcula `termsHash` (SHA-256 dos termos); evento `AGREEMENT_RECORDED` |
| `POST /api/agreements/{id}/accept` | `mediation.ts` | `AcceptAgreementRequest`; só o consumidor do chamado; `termsHash` diferente do atual → `409`; prazo vencido → `409` com `AGREEMENT_EXPIRED`; não pendente → `409` com `AGREEMENT_NOT_PENDING`; devolve `AcceptAgreementResponse` |
| `GET /api/admin/employees` | `admin.ts` | `EmployeeListQuery` (`page`, `pageSize`, `roleId`, `sectorId`, `enabled`, `q`), devolve `EmployeePage`; `STAFF_VIEW` (onda W6; caminho é suposição) |
| `POST /api/admin/employees` | `admin.ts` | `CreateEmployeeRequest`; `STAFF_MANAGE`; CPF repetido `409` com `fieldErrors.cpf`; **nunca devolve o CPF** |
| `PATCH /api/admin/employees/{id}` | `admin.ts` | `UpdateEmployeeRequest`; `STAFF_MANAGE`; corpo vazio `400` |
| `GET /api/admin/roles` | `admin.ts` | `RoleList`; `STAFF_PERMISSIONS` |
| `PATCH /api/admin/roles/{id}` | `admin.ts` | `UpdateRoleRequest`; devolve `RoleDetail`; nome ou alcance alterados atualizam a sessão |
| `PUT /api/admin/roles/{id}/permissions` | `admin.ts` | `UpdateRolePermissionsRequest`; substitui o conjunto; recusar (`409`) a edição que deixe a instalação sem conta com `INSTALLATION_CONFIGURE` |
| `POST /api/tickets/{id}/no-agreement` | `mediation.ts` | `NoAgreementRequest`; `MEDIATION_FORMALIZE`; evento `NO_AGREEMENT_RECORDED` |

Anexos: o mock também serve a URL pré-assinada (um `PUT` e um `GET` em
`/__mock/storage/{id}`, `access` sem sessão nem CSRF, só para o par de URLs de
`signed-url`), guarda os bytes em memória e aplica os limites do contrato (10 MB,
20 arquivos, JPEG, PNG, WebP e PDF; `413` e `415`).

### Planejadas pelos contratos, ainda sem cliente (prioridade 2 em diante)

Conversas, notificações (onda W3), ações de equipe e mediação (onda W5), funcionários e
cargos (onda W6) já têm cliente e estão na tabela acima. Categorias e setores de
administração também (`/api/admin/categories`, `/api/company/sectors`).

Para cada arquivo abaixo, **ler o contrato e derivar as rotas dele**; não inventar
caminhos. Se o contrato não disser o caminho, usar o padrão REST dos de cima e
registrar a escolha no README do pacote. Implementar na ordem das ondas de
[../../apps/web/PLAN.md](../../apps/web/PLAN.md) conforme cada onda for começar:

1. `surveys.ts`, `reports.ts`, `analytics.ts`, `audit.ts` (onda W7).

Rotas de IA (onda W4) só depois de a decisão de produto existir.

## Dados de demonstração (seed)

- Contas, uma por situação do frontend: consumidor identificado, consumidor anônimo
  (com chave de acesso conhecida, impressa no log de subida), e uma por cargo de equipe
  (funcionário, mediador, gerente, administrador) com as permissões do cargo.
  Senhas e chaves de demonstração ficam num único arquivo, marcadas como fictícias.
- Setores e categorias suficientes para o assistente e para os filtros.
- Chamados em **todos** os estados de `TicketStatus` e dos dois `TicketType`, com
  eventos coerentes com o estado, anexos prontos e pendentes, e conversas.
- Dados que cobrem as bordas: lista vazia (conta sem chamados), lista com mais de uma
  página, nome de arquivo com HTML (para o teste de escape), data no limite.
- Datas relativas ao momento da subida, para o seed nunca parecer antigo.

## Testes

- `app.inject`, com um navegador de teste que guarda o cookie (como
  `apps/api/test/support/harness.ts`), sem simular login: a sessão passa de verdade pelo
  mock.
- Por rota: caminho feliz, validação `400`, sem login `401`, sem CSRF `403`, sem permissão
  `403`, recurso de outro `404`.
- Um teste de **conformidade** que percorre cada rota da prioridade 1 e confirma que a
  resposta passa no schema de resposta do contrato.
- Um teste de que `POST /__mock/reset` devolve o estado inicial.
- Verificação, da raiz: `pnpm --filter @residencia/mock-api test`, `typecheck` e `lint`.

## Critérios de pronto

1. `pnpm --filter @residencia/mock-api dev` sobe o servidor e o `apps/web`, com
   `VITE_API_PROXY_TARGET` apontando para ele, completa o fluxo de ponta a ponta:
   acesso anônimo, registro de reclamação com anexo, "Minhas reclamações", detalhe com
   andamento e anexos.
2. Toda rota da prioridade 1 tem teste e passa na validação do contrato.
3. Teste, `typecheck` e `lint` do pacote passam, e os do `apps/web` continuam passando.
4. O README do pacote lista as rotas, as contas e chaves de demonstração, as suposições
   do mock e como usar `X-Mock-Fail`.

## Pontos em aberto (não decidir pelo mock)

- Isolamento e cadastro de empresas (multiempresa): o mock **não** modela `companyId`
  enquanto os contratos não o trouxerem.
- Contas entre empresas, administrador da plataforma, escala da pesquisa de satisfação,
  o que acompanha o `trackingCode` na consulta anônima. Seguir o contrato; se faltar,
  perguntar ao usuário em vez de inventar.
- Login de equipe: é só pelo gov.br e fica para uma etapa futura. No mock, as contas
  de equipe entram por uma rota **exclusiva do mock** (`POST /__mock/login-as`), que
  nunca deve existir na API real.
