import {
  DraftResponse,
  SatisfactionResponse,
  SubmitTicketResponse,
  TicketEventList,
  TicketPage as TicketPageSchema,
  TicketResponse,
  type AssignTicketRequest,
  type ChooseResolutionPathRequest,
  type CloseTicketRequest,
  type CreateTicketRequest,
  type PrioritizeTicketRequest,
  type ReopenTicketRequest,
  type ResolveTicketRequest,
  type RouteTicketRequest,
  type SaveDraftRequest,
  type SubmitSatisfactionRequest,
  type TicketListQuery,
  type TicketPage,
} from '@residencia/contracts';

import { ApiRequestError, apiRequest } from '@/lib/api/client';

const TICKETS_PATH = '/api/tickets';
const DRAFT_PATH = '/api/drafts/current';

/** Creates the chamado at submission; the draft is kept apart until then. */
export function createTicket(
  body: CreateTicketRequest,
  idempotencyKey?: string,
): Promise<SubmitTicketResponse> {
  return apiRequest({
    path: TICKETS_PATH,
    method: 'POST',
    body,
    idempotent: true,
    idempotencyKey,
    schema: SubmitTicketResponse,
  });
}

export function listTickets(query: Partial<TicketListQuery> = {}): Promise<TicketPage> {
  return apiRequest({
    path: TICKETS_PATH,
    query: definedParams(query),
    schema: TicketPageSchema,
  });
}

export function getTicket(ticketId: string): Promise<TicketResponse> {
  return apiRequest({
    path: `${TICKETS_PATH}/${encodeURIComponent(ticketId)}`,
    schema: TicketResponse,
  });
}

export function getTicketByTrackingCode(trackingCode: string): Promise<TicketResponse> {
  const normalized = trackingCode.trim().toUpperCase();
  return apiRequest({
    path: `${TICKETS_PATH}/by-code/${encodeURIComponent(normalized)}`,
    schema: TicketResponse,
  });
}

export function listTicketEvents(ticketId: string): Promise<TicketEventList> {
  return apiRequest({
    path: `${TICKETS_PATH}/${encodeURIComponent(ticketId)}/events`,
    schema: TicketEventList,
  });
}

// Staff actions: route, assign, priority, resolution-path, resolve and close. Each answers with the
// updated chamado.

function postAction(ticketId: string, action: string, body: unknown): Promise<TicketResponse> {
  return apiRequest({
    path: `${TICKETS_PATH}/${encodeURIComponent(ticketId)}/${action}`,
    method: 'POST',
    body,
    schema: TicketResponse,
  });
}

export function routeTicket(ticketId: string, body: RouteTicketRequest) {
  return postAction(ticketId, 'route', body);
}

export function assignTicket(ticketId: string, body: AssignTicketRequest) {
  return postAction(ticketId, 'assign', body);
}

export function prioritizeTicket(ticketId: string, body: PrioritizeTicketRequest) {
  return postAction(ticketId, 'priority', body);
}

export function chooseResolutionPath(ticketId: string, body: ChooseResolutionPathRequest) {
  return postAction(ticketId, 'resolution-path', body);
}

export function resolveTicket(ticketId: string, body: ResolveTicketRequest) {
  return postAction(ticketId, 'resolve', body);
}

export function reopenTicket(ticketId: string, body: ReopenTicketRequest) {
  return postAction(ticketId, 'reopen', body);
}

export function closeTicket(ticketId: string, body: CloseTicketRequest) {
  return postAction(ticketId, 'close', body);
}

function satisfactionPath(ticketId: string): string {
  return `${TICKETS_PATH}/${encodeURIComponent(ticketId)}/satisfaction`;
}

/** `null` when the chamado has no survey; the API answers 404 for that case. */
export async function getTicketSatisfaction(
  ticketId: string,
): Promise<SatisfactionResponse | null> {
  try {
    return await apiRequest({ path: satisfactionPath(ticketId), schema: SatisfactionResponse });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

export function submitTicketSatisfaction(
  ticketId: string,
  body: SubmitSatisfactionRequest,
): Promise<SatisfactionResponse> {
  return apiRequest({
    path: satisfactionPath(ticketId),
    method: 'POST',
    body,
    schema: SatisfactionResponse,
  });
}

/** `null` when the consumer has no draft; the API answers 404 for that case. */
export async function getDraft(): Promise<DraftResponse | null> {
  try {
    return await apiRequest({ path: DRAFT_PATH, schema: DraftResponse });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

export function saveDraft(body: SaveDraftRequest): Promise<DraftResponse> {
  return apiRequest({ path: DRAFT_PATH, method: 'PUT', body, schema: DraftResponse });
}

export function discardDraft(): Promise<void> {
  return apiRequest({ path: DRAFT_PATH, method: 'DELETE' });
}

/** Leaves out the keys the caller did not set, so the URL carries only real filters. */
function definedParams(
  query: Partial<TicketListQuery>,
): Record<string, string | number | boolean | undefined> {
  const params: Record<string, string | number | boolean | undefined> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params[key] = value;
  }
  return params;
}
