import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MessageResponse } from '@residencia/contracts';

import { listConversations, listMessages, sendMessage } from './api';

/** How often an open conversation looks for new messages when no live stream is connected. */
export const MESSAGES_POLL_MS = 15_000;
/** Slow safety poll kept even while live, so dropped publishes or gaps recover cleanly. */
export const MESSAGES_SAFETY_POLL_MS = 60_000;

export const conversationKeys = {
  forTicket: (ticketId: string) => ['conversations', 'ticket', ticketId] as const,
  draft: (accountId: string | null, conversationId: string) =>
    ['conversation-draft', accountId, conversationId] as const,
  messages: (conversationId: string) => ['conversations', 'messages', conversationId] as const,
};

export function useConversations(ticketId: string) {
  return useQuery({
    queryKey: conversationKeys.forTicket(ticketId),
    queryFn: () => listConversations(ticketId),
    enabled: ticketId !== '',
  });
}

/**
 * Pages of messages, newest page first: `nextCursor` reaches older ones. This direction is
 * an assumption, since the contract only says the list is cursor-paginated and append-only.
 */
export function useMessages(
  conversationId: string,
  { live = false, active = true }: { live?: boolean; active?: boolean } = {},
) {
  return useInfiniteQuery({
    queryKey: conversationKeys.messages(conversationId),
    queryFn: ({ pageParam }) => listMessages(conversationId, { cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: conversationId !== '',
    refetchInterval: active && (live ? MESSAGES_SAFETY_POLL_MS : MESSAGES_POLL_MS),
  });
}

/** Every loaded message, oldest first, which is how a conversation reads. */
export function flattenMessages(
  pages: readonly { data: readonly MessageResponse[] }[] | undefined,
): MessageResponse[] {
  const all = (pages ?? []).flatMap((page) => page.data);
  return all.sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
}

export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (content: string) => sendMessage(conversationId, { content }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: conversationKeys.messages(conversationId) }),
  });
}
