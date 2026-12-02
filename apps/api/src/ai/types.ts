import type {
  ActorKind,
  AiProvider,
  AiReplyTone,
  CompanyAiProvider,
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
/** Where and how to reach one company's remote provider. The key leaves only as a header. */
export interface ProviderConfig {
  provider: CompanyAiProvider;
  apiKey: string;
  model: string;
  /** No trailing slash. */
  baseUrl: string;
  timeoutMs: number;
}

/** What a client is built from: a remote provider, or one of the two local stand-ins. */
export type AiClientConfig = ProviderConfig | { provider: 'disabled' | 'mock' };

export interface AiCategory {
  id: string;
  name: string;
  description: string | null;
}

export interface ComplaintAssistInput {
  problem: string;
  request: string | undefined;
  categories: readonly AiCategory[];
  /** Known participant names (such as the signed-in account) scrubbed from free text before remote calls. */
  knownNames?: readonly string[];
}

/**
 * What a model may learn about a chamado: structured identity columns (names, e-mails, CPFs,
 * tracking codes, keys) are never attached, and free text plus category labels are scrubbed for
 * structured PII and known participant names before leaving for a remote provider.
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
  /** Known participant names on this chamado (consumer, assignee, mediator, staff authors). */
  knownNames?: readonly string[];
}

/** One per provider; the routes and tests depend only on this. */
export interface AiClient {
  readonly provider: AiProvider;
  readonly enabled: boolean;
  complaintAssist(input: ComplaintAssistInput): Promise<ComplaintAssistResponse>;
  summarize(context: TicketContext): Promise<TicketAiSummaryResponse>;
  replyDraft(context: TicketContext, tone: AiReplyTone): Promise<TicketAiReplyDraftResponse>;
}
