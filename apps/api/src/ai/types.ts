import type {
  ActorKind,
  AiProvider,
  AiReplyTone,
  ComplaintAssistResponse,
  MediationStatus,
  ResolutionPath,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';

/** An enabled category of the requesting company, the only ones a suggestion may name. */
export interface AiCategory {
  id: string;
  name: string;
  description: string | null;
}

export interface ComplaintAssistInput {
  problem: string;
  request: string | undefined;
  categories: readonly AiCategory[];
}

/**
 * What a model may learn about a chamado: no names, e-mails, CPFs, tracking codes or keys, and
 * free text is redacted before it leaves for a remote provider.
 */
export interface TicketContext {
  type: TicketType;
  status: TicketStatus;
  priority: TicketPriority | null;
  categoryName: string;
  problem: string;
  details: string | null;
  proposedSolution: string | null;
  resolutionPath: ResolutionPath | null;
  createdAt: Date;
  /** Oldest first. */
  events: { kind: TicketEventKind; actorKind: ActorKind; note: string | null; occurredAt: Date }[];
  /** The latest messages of every conversation, oldest first. */
  messages: { authorKind: ActorKind; content: string; sentAt: Date }[];
  mediationStatus: MediationStatus | null;
}

/** One per provider; the routes and tests depend only on this. */
export interface AiClient {
  readonly provider: AiProvider;
  readonly enabled: boolean;
  complaintAssist(input: ComplaintAssistInput): Promise<ComplaintAssistResponse>;
  summarize(context: TicketContext): Promise<TicketAiSummaryResponse>;
  replyDraft(context: TicketContext, tone: AiReplyTone): Promise<TicketAiReplyDraftResponse>;
}
