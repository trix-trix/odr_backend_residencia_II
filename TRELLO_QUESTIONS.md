# Perguntas para distribuir no Trello

Crie um cartão para cada seção Q01–Q15. São cartões de levantamento e decisão,
não tarefas de implementação. Eles correspondem ao [TODO.md](TODO.md): concluir
uma discussão não significa que a funcionalidade está implementada.

Listas sugeridas: **A distribuir → Em levantamento → Pronto para discussão → Decidido**.
As prioridades e áreas de revisão são sugestões, não atribuições já acordadas.
P0: resposta necessária para implementar o fluxo principal de chamados.
P1: responder antes de implementar a funcionalidade. P2: pode ser discutida depois do fluxo principal.

Preencha estes campos em cada cartão:

```text
Responsável: [uma pessoa do grupo]
Revisores: [nomes]
Prazo: [data]
Situação: A distribuir
Proposta e evidências: [link ou resumo]
Decisão: [pendente / resposta acordada e data]
Cartões de implementação relacionados: [links]
```

Cada responsável deve apresentar uma proposta, alternativas com vantagens e
limitações e pelo menos um exemplo concreto. O cartão passa para **Decidido**
quando o grupo registra a resposta, exemplos de aceitação e os próximos passos.
Dúvidas não resolvidas permanecem abertas, com responsável e prazo; não devem
virar regras implícitas durante a implementação.

## Premissas confirmadas

- Uma empresa por instalação; não existe entidade Company nem vínculo de usuário com empresa.
- Os setores pertencem à instalação. O administrador poderá configurar a identidade visual.
- `Call.type` recebe `CallType.RECLAMACAO` ou `CallType.DENUNCIA`.
- A autenticação usa sessões no servidor armazenadas no Redis. O Redis também será usado na sinalização dos WebSockets.
- Perfis atuais: CONSUMER, EMPLOYEE, MEDIATOR e ADMIN. O cadastro público cria apenas CONSUMER.
- Visitantes anônimos não têm um User persistido nem uma conta de visitante compartilhada.
- A autenticação por e-mail e senha está implementada; abertura e acompanhamento de chamados ainda não.

Não é necessário rediscutir essas premissas, salvo se houver mudança de requisito.

## Q01 — Definir os dados do chamado e as regras de abertura

**Prioridade:** P0 · **Revisão sugerida:** backend, frontend e requisitos
**Referência no TODO:** seções 2, 4, 5 e 6

- Como “caso”, “atendimento” e `Session` de conversa se relacionam com um `Call`?
- Quais campos são obrigatórios para RECLAMACAO e DENUNCIA? Quem pode abrir cada tipo?
- Uma denúncia precisa de regras diferentes de identificação e tratamento?
- Quem administra as categorias? Todo chamado precisa de uma categoria?
- A revisão antes do envio acontece apenas no frontend ou exige salvar rascunhos no servidor?

**Entrega esperada:** desenho simples das entidades e relações, tabela de campos
por tipo e exemplos de envio válido e inválido para cada perfil e tipo permitido.

## Q02 — Definir o acesso anônimo e o código de acompanhamento

**Prioridade:** P0 · **Revisão sugerida:** backend/segurança, frontend e requisitos
**Referência no TODO:** seções 2, 3, 4 e 10 · **Relacionados:** Q01 e Q03

- O que um visitante anônimo pode enviar, consultar, responder ou baixar?
- O código de acompanhamento basta para acessar o chamado ou é necessária outra comprovação?
- Como emitir, proteger contra tentativas de adivinhação, recuperar e revogar códigos?
- Perder a sessão do navegador afeta o acompanhamento? O que acontece se a pessoa perder o código?
- Um chamado anônimo pode ser vinculado a uma conta depois? Como comprovar a titularidade?

**Entrega esperada:** tabela de acesso e exemplos para código válido, inválido,
perdido, uso em outro navegador, acesso a anexos e vínculo posterior com uma conta.

## Q03 — Definir permissões e vínculos com setores

**Prioridade:** P0 · **Revisão sugerida:** requisitos e backend/segurança
**Referência no TODO:** seções 2, 3, 5, 6 e 10 · **Relacionados:** Q01, Q02 e Q04

- O que cada perfil pode fazer com chamados, mensagens, setores e relatórios?
- Funcionários acessam apenas chamados atribuídos a eles, todos do setor ou todos da instalação?
- Uma pessoa pode pertencer a vários setores ou precisar de mais de um perfil?
- Como `Collaborator` se relaciona com `User`: dados do funcionário, identidade separada ou modelo redundante?
- O que um mediador pode consultar antes de aceitar e depois de encerrar a mediação?
- Quem pode visualizar a identidade de quem abriu uma DENUNCIA?

**Entrega esperada:** matriz de perfil × operação × alcance do acesso, com exemplos
permitidos e negados. Mudanças no modelo atual de um perfil por usuário precisam ser decididas explicitamente.

## Q04 — Definir hierarquia dos setores, encaminhamento e prioridade

**Prioridade:** P0 · **Revisão sugerida:** requisitos e backend
**Referência no TODO:** seções 2, 3 e 5 · **Relacionados:** Q01 e Q03

- O campo `hierarchy` representa subordinação, ordem de escalonamento ou classificação?
- Quem cria, altera e desativa setores? O que acontece com seus chamados abertos?
- O encaminhamento inicial é manual ou automático? Quem atribui um funcionário?
- Como funcionam transferências, reatribuições e a fila de chamados sem responsável?
- Quem define HIGH/MEDIUM/LOW e com quais critérios? Existem prazos de atendimento?

**Entrega esperada:** regras dos setores e um exemplo de abertura, atribuição e
transferência, incluindo o caso de um setor sem funcionário disponível.

## Q05 — Definir estados do chamado e regras de resolução

**Prioridade:** P0 · **Revisão sugerida:** requisitos, backend e frontend
**Referência no TODO:** seções 2, 5, 7 e 10 · **Relacionados:** Q01, Q04, Q06 e Q07

- Quais são os estados do chamado e quem pode executar cada transição?
- Enviar uma mensagem altera o estado ou apenas acrescenta um evento ao histórico?
- O que caracteriza negociação, resolução e “outra solução”?
- Um chamado pode ser cancelado, reaberto ou encerrado sem resposta do consumidor?
- Quais mudanças exigem justificativa ou resultado registrado? As regras variam entre os dois tipos?

**Entrega esperada:** tabela de transições com estado de origem, ação, perfil,
estado de destino e condições; um fluxo completo e exemplos que a API deve rejeitar.

## Q06 — Especificar o ciclo da mediação

**Prioridade:** P1 · **Revisão sugerida:** requisitos, backend e frontend
**Referência no TODO:** seções 2, 5, 7 e 10 · **Relacionados:** Q03, Q05 e Q09

- Quem solicita mediação, escolhe o mediador e aceita ou recusa participar?
- Um mediador pode recusar a atribuição? Para onde o chamado segue nesse caso?
- Como registrar acordo, recusa e ausência de acordo?
- “Formalizar resultado” exige texto, documento, confirmação das partes ou outro registro?
- Qual é o estado do chamado após cada resultado da mediação?

**Entrega esperada:** tabela de estados e resultados da mediação, diferenciando
recusa de início de conclusão sem acordo, com o efeito de cada resultado sobre o chamado.

## Q07 — Definir pesquisa de satisfação e encerramento

**Prioridade:** P1 · **Revisão sugerida:** requisitos, frontend e backend
**Referência no TODO:** seções 2, 7 e 10 · **Relacionados:** Q05 e Q06

- Quais perguntas e escala de avaliação serão usadas? Haverá comentário livre?
- Responder é opcional? Uma pesquisa sem resposta pode impedir o encerramento?
- Quem responde em um chamado anônimo e como essa ação é autorizada?
- É possível responder novamente ou editar a resposta? Existe prazo?

**Entrega esperada:** estrutura da pesquisa e regras para responder, pular, editar
e encerrar o chamado com ou sem avaliação.

## Q08 — Definir o tratamento dos anexos

**Prioridade:** P1 · **Revisão sugerida:** backend/infraestrutura e frontend
**Referência no TODO:** seções 4, 6 e 10 · **Relacionados:** Q01, Q02 e Q03

- Quais tipos de arquivo, tamanhos máximos e limites por chamado serão aceitos?
- Onde os arquivos serão armazenados e quais recursos de infraestrutura estão disponíveis?
- Quem pode enviar, baixar ou remover anexos, inclusive no acesso anônimo?
- Como tratar falhas de envio, rascunhos abandonados, retenção e exclusão?
- Quais validações ou verificações são necessárias antes de disponibilizar um arquivo?

**Entrega esperada:** contrato de envio e download, limites, regras de acesso e
proposta de armazenamento com os recursos necessários para operá-la.

## Q09 — Especificar o chat e a sinalização por WebSocket

**Prioridade:** P1 · **Revisão sugerida:** backend, frontend e infraestrutura
**Referência no TODO:** seções 6, 7 e 10 · **Relacionados:** Q02, Q03, Q05 e Q06

- Quantas conversas um chamado pode ter e quem participa de cada uma?
- Observações internas dos funcionários ficam separadas das mensagens visíveis ao consumidor?
- Indicadores de digitação, entrega/leitura, edição e exclusão fazem parte do escopo?
- Como tratar reconexão, mensagens duplicadas, eventos perdidos e expiração da sessão?
- Quais eventos usam Redis e como coordenar assinaturas autorizadas e histórico
  persistido quando houver várias instâncias da aplicação?

**Entrega esperada:** contrato de mensagens/eventos e sequência de reconexão e
autenticação. O uso do Redis para sinalização está confirmado; os eventos ainda precisam ser definidos.

## Q10 — Definir os requisitos restantes de gestão de contas

**Prioridade:** P1 · **Revisão sugerida:** backend/segurança, requisitos e responsável pela implantação
**Referência no TODO:** seções 2, 3 e 10 · **Relacionados:** Q03 e Q15

- Como criar o primeiro ADMIN e as contas de funcionários e mediadores?
- Quais fluxos de confirmação de e-mail, recuperação de senha e troca de e-mail são necessários?
- O que significa login “gov”? O provedor está disponível para o projeto e entra na primeira entrega?
- Como revogar sessões após desativação, recuperação de senha ou mudança de perfil?
- Quais controles contra abuso e configurações de origem do frontend são necessários?

**Entrega esperada:** proposta de criação e gestão de contas, dependências externas
e regras de revogação. Hoje as sessões mantêm os dados e o perfil do momento do login.

## Q11 — Definir o escopo da assistência por IA e o consentimento

**Prioridade:** P2 · **Revisão sugerida:** requisitos, IA/backend e frontend
**Referência no TODO:** seções 2, 9 e 10 · **Relacionados:** Q01 e Q15

- A assistência por IA entra na primeira entrega? Quais perfis podem usá-la?
- O que uma sugestão altera e o usuário precisa confirmar a alteração?
- Qual será o texto de consentimento e recusa? Quais são as regras de moderação?
- Quais dados podem ser enviados ao provedor? Quem fornece credenciais e orçamento?
- O que mostrar quando uma sugestão é bloqueada ou o provedor falha?

**Entrega esperada:** exemplos de aceitação e rejeição de sugestões, recusa de uso
e continuidade manual. O modelo de IA está desativado; a integração ainda não existe.

## Q12 — Definir relatórios e exportações

**Prioridade:** P2 · **Revisão sugerida:** requisitos, backend e frontend
**Referência no TODO:** seções 2, 8 e 10 · **Relacionados:** Q03, Q05 e Q07

- Quais indicadores são necessários e qual é a fórmula e origem dos dados de cada um?
- Qual data de referência, fuso horário, filtros e agrupamentos serão usados?
- Quais perfis podem consultar e exportar? Identidades de denunciantes devem ser ocultadas?
- Quais formatos de exportação e volumes de dados são esperados?

**Entrega esperada:** lista priorizada de relatórios com definições, exemplos,
filtros e permissões. Os relatórios são da instalação, sem consolidação de várias empresas.

## Q13 — Definir notificações

**Prioridade:** P2 · **Revisão sugerida:** requisitos, backend e frontend
**Referência no TODO:** seções 2 e 8 · **Relacionados:** Q02, Q05, Q09 e Q10

- Quais eventos geram notificações, para quem e por quais canais?
- Visitantes anônimos recebem notificações? Quais dados de contato seriam necessários?
- Quais preferências podem ser alteradas por usuários e administradores?
- Como tratar novas tentativas, notificações duplicadas e falhas de entrega?

**Entrega esperada:** tabela de evento × destinatário × canal e detalhes dos
provedores e configurações necessários.

## Q14 — Definir identidade visual e configurações administrativas

**Prioridade:** P1 · **Revisão sugerida:** frontend, requisitos e backend
**Referência no TODO:** seções 2, 8 e 10 · **Relacionados:** Q03, Q04 e Q05

- Quais itens podem ser personalizados: cores, logo, nome exibido, textos e outros?
- Quais formatos, limites e valores padrão serão usados? É necessário pré-visualizar ou restaurar padrões?
- Quais configurações visuais precisam ser consultadas antes do login?
- “Fluxos de atendimento configuráveis” significa opções predefinidas ou um editor de fluxos?
- Como mudanças em categorias e configurações afetam chamados existentes?

**Entrega esperada:** campos de configuração, limites entre APIs públicas e
administrativas e decisão explícita sobre o grau de personalização dos fluxos.
Não introduzir uma entidade Company.

## Q15 — Definir o escopo da primeira entrega e os critérios de aceite

**Prioridade:** P0 · **Revisão sugerida:** grupo completo e representante do projeto/solicitante
**Referência no TODO:** seções 1 a 10 · **Relacionados:** todos os cartões

- Quais jornadas completas precisam funcionar na primeira demonstração?
- O que pode ficar para depois: login governamental, IA, mediação, relatórios ou personalização avançada?
- Qual é a data da demonstração, quem aprova e quais ambientes e recursos estão disponíveis?
- Quais exemplos de aceitação devem passar? Quem valida a integração entre backend e frontend?
- Quem verificará a compatibilidade com JDK 21 e as instruções de configuração local?

**Entrega esperada:** lista do que entra e fica fora, critérios da demonstração,
responsáveis, dependências e datas. O TODO inteiro não deve ser tratado como compromisso automático de MVP.
