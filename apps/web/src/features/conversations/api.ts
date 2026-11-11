import {
  ConversationList,
  MessagePage,
  MessageResponse,
  type MessageQuery,
  type SendMessageRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

// The contracts define the shapes but not the paths. These follow the REST pattern of
// the routes that exist and are an assumption until the API implements them.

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
