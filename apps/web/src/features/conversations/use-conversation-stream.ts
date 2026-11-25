import { useQueryClient } from '@tanstack/react-query';

import { ticketKeys } from '@/features/tickets/queries';
import { selectedCompany } from '@/lib/company';
import { useRealtimeStream } from '@/lib/use-realtime-stream';

import { conversationKeys } from './queries';

export function useConversationStream(conversationId: string, ticketId: string) {
  const queryClient = useQueryClient();
  const slug = selectedCompany();
  const key = `${conversationId}:${ticketId}:${slug ?? ''}`;
  const path =
    conversationId && slug
      ? `/api/ws/conversations/${encodeURIComponent(conversationId)}?company=${encodeURIComponent(slug)}`
      : null;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) });
    void queryClient.invalidateQueries({ queryKey: ticketKeys.events(ticketId) });
  };

  return useRealtimeStream({
    enabled: Boolean(conversationId && slug),
    key,
    path,
    onReady: invalidate,
    onEvent: (event) => {
      if (event.type === 'message.created') invalidate();
    },
  });
}
