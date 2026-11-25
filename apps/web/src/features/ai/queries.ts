import { useMutation, useQuery } from '@tanstack/react-query';

import type { AiReplyTone, ComplaintAssistRequest } from '@residencia/contracts';

import {
  getAiStatus,
  requestComplaintAssist,
  requestReplyDraft,
  requestTicketSummary,
} from './api';

export const aiKeys = {
  status: ['ai', 'status'] as const,
};

export function useAiStatus() {
  return useQuery({ queryKey: aiKeys.status, queryFn: getAiStatus, staleTime: 5 * 60_000 });
}

/** Whether AI controls may be shown: only once the API says assistance is on. */
export function useAiEnabled(): boolean {
  return useAiStatus().data?.enabled === true;
}

// Suggestions are not cached: each request is a deliberate action and its answer is reviewed
// once, then applied or discarded.

export function useComplaintAssist() {
  return useMutation({
    mutationFn: (body: ComplaintAssistRequest) => requestComplaintAssist(body),
  });
}

export function useTicketSummary(ticketId: string) {
  return useMutation({ mutationFn: () => requestTicketSummary(ticketId) });
}

export function useReplyDraft(ticketId: string) {
  return useMutation({ mutationFn: (tone: AiReplyTone) => requestReplyDraft(ticketId, tone) });
}
