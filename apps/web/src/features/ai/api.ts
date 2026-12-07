import {
  AdminAiSettingsResponse,
  AiStatusResponse,
  ComplaintAssistResponse,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
  type AiReplyTone,
  type ComplaintAssistRequest,
  type UpdateAiSettingsRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

const id = encodeURIComponent;

export function getAiStatus(): Promise<AiStatusResponse> {
  return apiRequest({ path: '/api/ai/status', schema: AiStatusResponse });
}

export function requestComplaintAssist(
  body: ComplaintAssistRequest,
): Promise<ComplaintAssistResponse> {
  return apiRequest({
    path: '/api/ai/complaint-assist',
    method: 'POST',
    body,
    schema: ComplaintAssistResponse,
  });
}

export function requestTicketSummary(ticketId: string): Promise<TicketAiSummaryResponse> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/ai/summary`,
    method: 'POST',
    schema: TicketAiSummaryResponse,
  });
}

export function requestReplyDraft(
  ticketId: string,
  tone: AiReplyTone,
): Promise<TicketAiReplyDraftResponse> {
  return apiRequest({
    path: `/api/tickets/${id(ticketId)}/ai/reply-draft`,
    method: 'POST',
    body: { tone },
    schema: TicketAiReplyDraftResponse,
  });
}

export function getAdminAiSettings(): Promise<AdminAiSettingsResponse> {
  return apiRequest({ path: '/api/admin/ai-settings', schema: AdminAiSettingsResponse });
}

export function updateAdminAiSettings(
  body: UpdateAiSettingsRequest,
): Promise<AdminAiSettingsResponse> {
  return apiRequest({
    path: '/api/admin/ai-settings',
    method: 'PUT',
    body,
    schema: AdminAiSettingsResponse,
  });
}

export function deleteAdminAiSettings(): Promise<void> {
  return apiRequest({ path: '/api/admin/ai-settings', method: 'DELETE' });
}
