import type {
  ConversationType,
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
