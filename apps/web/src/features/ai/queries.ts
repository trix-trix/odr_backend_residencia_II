import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  AiReplyTone,
  ComplaintAssistRequest,
  UpdateAiSettingsRequest,
} from '@residencia/contracts';

import {
  deleteAdminAiSettings,
  getAdminAiSettings,
  getAiStatus,
  requestComplaintAssist,
  requestReplyDraft,
  requestTicketSummary,
  updateAdminAiSettings,
} from './api';

export const aiKeys = {
  status: ['ai', 'status'] as const,
  adminSettings: ['ai', 'admin-settings'] as const,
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

export function useAdminAiSettings() {
  return useQuery({ queryKey: aiKeys.adminSettings, queryFn: getAdminAiSettings });
}

/** Saving or removing the settings changes what `/api/ai/status` says, so it is read again. */
export function useUpdateAdminAiSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateAiSettingsRequest) => updateAdminAiSettings(body),
    onSuccess: (updated) => {
      queryClient.setQueryData(aiKeys.adminSettings, updated);
      return queryClient.invalidateQueries({ queryKey: aiKeys.status });
    },
  });
}

export function useDeleteAdminAiSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteAdminAiSettings,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: aiKeys.adminSettings }),
        queryClient.invalidateQueries({ queryKey: aiKeys.status }),
      ]),
  });
}
