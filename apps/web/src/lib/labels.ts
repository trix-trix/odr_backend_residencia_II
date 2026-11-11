import type {
  AgreementParty,
  AgreementStatus,
  ConversationType,
  MediationStatus,
  NoAgreementReason,
  ResolutionPath,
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

export const mediationStatusLabels: Record<MediationStatus, string> = {
  FORWARDED: 'Aguardando mediador',
  REFUSED: 'Recusada',
  IN_PROGRESS: 'Em andamento',
  AGREEMENT_PENDING: 'Acordo pendente',
  CLOSED: 'Encerrada',
};

export const agreementStatusLabels: Record<AgreementStatus, string> = {
  PENDING: 'Aguardando aceite',
  EFFECTIVE: 'Em vigor',
  EXPIRED: 'Expirado',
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
