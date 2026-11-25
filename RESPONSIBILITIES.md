# Plano de Desenvolvimento Backend - Divisão de Responsabilidades (6 Desenvolvedores)

> [!WARNING]
> Este documento reflete a arquitetura legada e superada (`Java 21` / `Spring Boot` /
> empresa única / `Flyway`), removida durante a migração para Node/TypeScript, e é
> mantido apenas para contexto histórico. Os colaboradores devem seguir as diretrizes e
> arquitetura atuais em [AGENTS.md](AGENTS.md), [README.md](README.md), [TODO.md](TODO.md)
> e [HANDOFF.md](HANDOFF.md) (`company_id` multi-tenant com PostgreSQL RLS, Fastify 5 e
> Drizzle ORM).

**Projeto:** ODRCOM Residencia Backend (`Java 21` · `Spring Boot 4.1` · `Spring Data JDBC` · `Redis` · `PostgreSQL`)

Este documento define a organização técnica e a alocação de responsabilidades entre os 6 desenvolvedores do time, alinhado à arquitetura real do repositório ([AGENTS.md](AGENTS.md)), isolamento de domínios e contratos acordados.

---

## Divisão por Módulos e Responsabilidades

### Dev 1: IAM & Governança de Acesso (Identity & Access Management)
- **Foco:** Ciclo de vida de contas administrativas e de funcionários, controle de acesso baseado em permissões (RBAC) e segurança de sessões.
- **O que já está pronto:**
  - Login/registro de consumidor com senha (`/api/auth/register`, `/api/auth/login`).
  - Acesso anônimo com `AccessKey` via selector e verifier hash (`/api/auth/anonymous`, `/api/auth/key`).
  - Autenticação Gov.br OIDC para funcionários mapeada por CPF verificado (`GovBrOidcUserService`).
  - Sessões no servidor e CSRF persistidos no Redis (`residencia:session`).
  - Primeiro ADMIN provisionado via bootstrap de configuração (`BootstrapAdminService`).
  - Estrutura base de cargos e máscaras de bits (`role`, `Permission`, `RoleCode`).
- **Entregáveis pendentes:**
  - CRUD administrativo de cargos (`Role`) com regras de guarda (proibir exclusão de roles de sistema e garantir ao menos um titular ativo de `INSTALLATION_CONFIGURE`).
  - Aplicação de `AccessScope` nas regras de serviço (delimitar ações do Gerente apenas ao seu próprio `Sector` vs `Installation`).
  - Gestão administrativa de funcionários (`Employee`): ativação, desativação, troca de setor e cargo.
  - Revogação ativa de sessões no Redis quando um funcionário for desativado ou tiver permissões alteradas.
  - Recuperação de senha e confirmação de e-mail para consumidores identificados.
  - Conversão de conta anônima em identificada e rotação de `AccessKey`.
- **Tabelas principais:** `role`, `employee`, `consumer`.

---

### Dev 2: Estrutura Organizacional & Identidade da Instalação
- **Foco:** Dados da empresa titular da instalação, customizações visuais/gerais e estrutura hierárquica de setores e filiais.
- **Atenção arquitetural:** Não existe CRUD de múltiplas empresas nem coluna `companyId`. O banco atende a uma única empresa instalada. A tabela `company` legada de `V1` está em desuso propositalmente.
- **Entregáveis:**
  - **Identidade da Instalação:** Tabela de linha única para os dados da empresa (`legal_name`, `trade_name`, `cpf_cnpj`) e configurações visuais (cores da UI, logotipo, termos de uso, canais oficiais).
  - **Setores (`Sector`):** CRUD de setores e filiais, controle de hierarquia/classificação e regras de desativação (tratamento de chamados em aberto).
  - Endpoints públicos para consulta da identidade visual e termos antes do login.
  - Endpoints administrativos para parametrização dos fluxos e regras da instalação.
- **Tabelas principais:** `installation_config` (ou `company_identity`), `sector`.

---

### Dev 3: Motor de Triagem e Chamados (Ticketing & Life Cycle)
- **Foco:** Ciclo de vida das reclamações e denúncias, formulário de abertura, máquina de estados e integração com IA.
- **Entregáveis:**
  - **Abertura de Chamado (`Call`):** Suporte a `CallType.RECLAMACAO` e `CallType.DENUNCIA`.
  - Emissão e vinculação de código de rastreio para chamados anônimos vs chamados de consumidores logados.
  - **Categorias (`Category`):** CRUD administrativo de categorias e seleção no fluxo de envio.
  - **Máquina de Estados do Chamado:** Transições permitidas (`ABERTO`, `EM_ANALISE`, `ENCAMINHADO_SETOR`, `EM_NEGOCIACAO`, `EM_MEDIACAO`, `RESOLVIDO`, `ENCERRADO`).
  - Regras de prioridade (`CallPriority`: `HIGH`, `MEDIUM`, `LOW`) e fila de chamados pendentes de triagem.
  - **Assistência por IA (Opcional):** Integração com Google GenAI para sugestões de redação na abertura (com moderação, consentimento e fallback manual sem IA).
- **Tabelas principais:** `call`, `call_history`, `category`.

---

### Dev 4: Serviço de Armazenamento e Mídia (Storage & Attachments)
- **Foco:** Upload seguro, validação, armazenamento e entrega de arquivos para chamados e mensagens de chat.
- **Entregáveis:**
  - Contrato de upload/download de anexos para chamados (`call_attachment`) e mensagens (`message_attachment`).
  - Validação estrita de segurança: verificação real de MIME types, sanitização de nomes de arquivos e limites de tamanho por arquivo/chamado.
  - Autorização de acesso a anexos: validação se quem requisita o download é o dono do chamado (autenticado ou via código de rastreio), o funcionário alocado ou administrador.
  - Abstração de armazenamento (`StoragePort`): implementação em disco local (desenvolvimento) e compatibilidade com Object Storage S3/MinIO (produção).
- **Tabelas principais:** `call_attachment`, `message_attachment`.

---

### Dev 5: Motor de Comunicação, Chat e Mediação (Real-time & Mediation)
- **Foco:** Conversas entre consumidor e empresa, mediação de conflitos e sinalização em tempo real via WebSockets.
- **Entregáveis:**
  - **Estrutura de Conversas:** Criação e persistência de `Session` e `Message` vinculadas aos chamados.
  - Diferenciação entre mensagens públicas (visíveis a consumidor e atendente) e notas internas entre funcionários.
  - **Ciclo de Mediação:**
    - O funcionário designado atua como mediador no caso.
    - Solicitação, aceite e recusa justificada de mediação.
    - Registro de reuniões/mensagens de mediação.
    - Formalização do resultado: celebração de acordo, declaração de não acordo ou encerramento.
  - **Tempo Real:** Sinalização de novas mensagens, digitação e status de leitura via WebSockets, utilizando Redis Pub/Sub (`residencia:topic:*`) para suportar múltiplas instâncias da aplicação.
- **Tabelas principais:** `session`, `session_participant`, `message`, `mediation_record`.

---

### Dev 6: Notificações, Filas/Workers (Queue & Cache) e Relatórios
- **Foco:** Infraestrutura de mensageria assíncrona, entrega de notificações, cacheamento e queries analíticas.
- **Entregáveis:**
  - **Infraestrutura Redis de Filas & Workers:**
    - Configuração de `RedisQueueService` com enfileiramento genérico, consumo assíncrono (workers), retentativas e Dead-Letter Queue (`residencia:queue:*:dlq`).
    - Configuração de Spring Cache (`@EnableCaching`, `RedisCacheManager`) com TTLs e isolamento sob `residencia:cache:*`.
  - **Notificações:** Disparo em segundo plano via worker de e-mails/notificações quando o chamado mudar de status, houver nova mensagem ou atribuição.
  - **Pesquisa de Satisfação:** Coleta e validação da pesquisa pós-resolução antes do fechamento.
  - **Relatórios & Analytics:** Consultas otimizadas para dashboard (tempo médio de resposta, índice de acordos, volume por setor/categoria, taxa de resolução).
- **Tabelas principais:** `notification_outbox`, `satisfaction_survey`.

---

## Estratégias para Evitar Conflitos de Código

1. **Arquitetura Hexagonal Modular (Ports & Adapters):**
   - O projeto mantém o padrão arquitetural estabelecido, organizado por pacotes de responsabilidade:
     - `core/domain`: Entidades, agregados e enums do domínio.
     - `core/service`: Regras de negócio e orquestração.
     - `core/port`: Interfaces de persistência e serviços externos.
     - `adapters/web`: Controllers REST, DTOs e validações.
     - `adapters/security`: Autenticação, autorização e gerenciamento de sessões.
   - Nenhum serviço deve acessar o repositório de outro módulo diretamente; deve-se utilizar o Service ou Port correspondente.

2. **Isolamento de Namespaces no Redis:**
   - **Sessões HTTP:** `residencia:session:*`
   - **Cache de dados:** `residencia:cache:*`
   - **Filas de tarefas:** `residencia:queue:*` e `residencia:queue:*:dlq`
   - **Canais Pub/Sub (tempo real):** `residencia:topic:*`

3. **Gestão de Migrations no Flyway:**
   - As migrações existentes são `V1` a `V4`.
   - Desenvolvedores devem combinar previamente a ordem sequencial das novas versões (`V5__...`, `V6__...`) ou consolidá-las via branches de integração antes do merge na branch principal.
