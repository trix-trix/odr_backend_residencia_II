import type {
  AccessScope,
  AgreementParty,
  AgreementStatus,
  AuditAction,
  ConversationType,
  ExternalSignatureStatus,
  MediationStatus,
  NoAgreementReason,
  Permission,
  ResolutionPath,
  SignatureProvider,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';

// Record<Tipo, string> makes the compiler reject a label map that misses an enum value.

export const ticketStatusLabels: Record<TicketStatus, string> = {
  SUBMITTED: 'Registrado',
  ROUTED: 'Encaminhado ao setor',
  IN_SERVICE: 'Em atendimento',
  IN_NEGOTIATION: 'Em negociação',
  IN_MEDIATION: 'Em mediação',
  RESOLVED: 'Resolvido',
  CLOSED: 'Caso encerrado',
};

export const ticketTypeLabels: Record<TicketType, string> = {
  RECLAMACAO: 'Reclamação',
  DENUNCIA: 'Denúncia',
};

export const ticketPriorityLabels: Record<TicketPriority, string> = {
  LOW: 'Baixa',
  MEDIUM: 'Média',
  HIGH: 'Alta',
};

export const resolutionPathLabels: Record<ResolutionPath, string> = {
  NEGOTIATION: 'Negociação',
  MEDIATION: 'Mediação',
  OTHER: 'Outra solução',
};

export const conversationTypeLabels: Record<ConversationType, string> = {
  ATTENDANCE: 'Atendimento',
  MEDIATION: 'Mediação',
};

export const permissionLabels: Record<Permission, string> = {
  TICKET_SUBMIT: 'Registrar chamados',
  TICKET_VIEW_OWN: 'Ver os próprios chamados',
  TICKET_REPLY: 'Responder nos próprios chamados',
  SURVEY_RESPOND: 'Responder pesquisas',
  TICKET_VIEW_ASSIGNED: 'Ver chamados atribuídos',
  TICKET_VIEW_ALL: 'Ver todos os chamados',
  TICKET_RESPOND: 'Atender chamados',
  TICKET_ASSIGN: 'Atribuir e encaminhar chamados',
  TICKET_PRIORITIZE: 'Definir prioridade',
  TICKET_CLOSE: 'Encerrar chamados',
  MEDIATION_CONDUCT: 'Conduzir mediações',
  MEDIATION_FORMALIZE: 'Formalizar acordos',
  STAFF_VIEW: 'Ver a equipe',
  STAFF_MANAGE: 'Gerenciar a equipe',
  STAFF_PERMISSIONS: 'Gerenciar cargos e permissões',
  SECTOR_MANAGE: 'Gerenciar setores',
  CATEGORY_MANAGE: 'Gerenciar categorias',
  INSTALLATION_CONFIGURE: 'Configurar a instalação',
  REPORT_VIEW: 'Ver relatórios',
  REPORT_EXPORT: 'Exportar relatórios',
  DENUNCIATION_VIEW: 'Ver denúncias (Compliance)',
  CLIMATE_SURVEY_MANAGE: 'Gerir a pesquisa de clima e ver os resultados',
};

export const accessScopeLabels: Record<AccessScope, string> = {
  SELF: 'Somente os próprios',
  SECTOR: 'Do setor',
  FILIAL: 'Da filial',
  INSTALLATION: 'De toda a instalação',
};

export const auditActionLabels: Record<AuditAction, string> = {
  REPORT_EXPORTED: 'Relatório exportado',
  ROLE_UPDATED: 'Cargo alterado',
  ROLE_PERMISSIONS_UPDATED: 'Permissões de cargo alteradas',
  EMPLOYEE_CREATED: 'Funcionário cadastrado',
  EMPLOYEE_UPDATED: 'Funcionário alterado',
  AI_SETTINGS_UPDATED: 'Configuração de IA alterada',
  CLIMATE_SURVEY_CREATED: 'Pesquisa de clima criada',
  CLIMATE_SURVEY_OPENED: 'Pesquisa de clima aberta',
  CLIMATE_SURVEY_CLOSED: 'Pesquisa de clima encerrada',
};

export const mediationStatusLabels: Record<MediationStatus, string> = {
  FORWARDED: 'Aguardando mediador',
  REFUSED: 'Recusada',
  IN_PROGRESS: 'Em andamento',
  AGREEMENT_PENDING: 'Acordo pendente',
  CLOSED: 'Encerrada',
  DEADLINE_EXPIRED: 'Prazo expirado',
};

export const agreementStatusLabels: Record<AgreementStatus, string> = {
  PENDING: 'Aguardando assinaturas',
  EFFECTIVE: 'Em vigor',
  EXPIRED: 'Expirado',
};

export const signatureProviderLabels: Record<SignatureProvider, string> = {
  INTERNAL: 'Assinatura eletrônica interna',
  GOVBR: 'Gov.br Assinatura',
  CLICKSIGN: 'Clicksign',
  DOCUSIGN: 'DocuSign',
};

export const externalSignatureStatusLabels: Record<ExternalSignatureStatus, string> = {
  NONE: 'Não enviado',
  PENDING: 'Aguardando assinatura externa',
  SIGNED: 'Assinado externamente',
  DECLINED: 'Recusado externamente',
  EXPIRED: 'Envelope expirado',
};

export const agreementPartyLabels: Record<AgreementParty, string> = {
  CONSUMER: 'Consumidor',
  COLLABORATOR: 'Colaborador',
  COMPANY: 'Empresa',
};

export const noAgreementReasonLabels: Record<NoAgreementReason, string> = {
  PARTY_REFUSAL: 'Uma das partes recusou',
  NO_AGREEMENT: 'As partes não chegaram a um acordo',
  DEADLINE_EXPIRED: 'O prazo terminou',
};

export const ticketEventKindLabels: Record<TicketEventKind, string> = {
  SUBMITTED: 'Chamado registrado',
  ROUTED: 'Encaminhado ao setor',
  ASSIGNED: 'Atribuído a um atendente',
  PRIORITISED: 'Prioridade definida',
  REPLIED: 'Resposta enviada',
  STATUS_CHANGED: 'Situação alterada',
  RESOLUTION_PATH_CHOSEN: 'Caminho de resolução escolhido',
  MEDIATION_ACCEPTED: 'Mediação aceita',
  MEDIATION_REFUSED: 'Mediação recusada',
  AGREEMENT_RECORDED: 'Acordo registrado',
  NO_AGREEMENT_RECORDED: 'Resultado sem acordo registrado',
  RESULT_FORMALISED: 'Resultado formalizado',
  RESOLVED: 'Caso resolvido',
  CLOSED: 'Caso encerrado',
};
