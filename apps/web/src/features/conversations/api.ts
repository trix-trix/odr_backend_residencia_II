import {
  ConversationList,
  MessagePage,
  MessageResponse,
  type MessageQuery,
  type SendMessageRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

// Paths as the API serves them; see the README's Conversations API.

export function listConversations(ticketId: string): Promise<ConversationList> {
  return apiRequest({
    path: `/api/tickets/${encodeURIComponent(ticketId)}/conversations`,
    schema: ConversationList,
  });
}

export function listMessages(
  conversationId: string,
  query: Partial<MessageQuery> = {},
): Promise<MessagePage> {
  return apiRequest({
    path: `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    query: { cursor: query.cursor, pageSize: query.pageSize },
    schema: MessagePage,
  });
}

export function sendMessage(
  conversationId: string,
  body: Pick<SendMessageRequest, 'content'>,
): Promise<MessageResponse> {
  return apiRequest({
    path: `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    method: 'POST',
    body,
    idempotent: true,
    schema: MessageResponse,
  });
}
