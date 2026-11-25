// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MessageResponse } from '@residencia/contracts';

import { listConversations, listMessages, sendMessage } from './api';
import {
  conversationKeys,
  flattenMessages,
  MESSAGES_POLL_MS,
  MESSAGES_SAFETY_POLL_MS,
  useConversations,
  useMessages,
  useSendMessage,
} from './queries';

vi.mock('./api', () => ({
  listConversations: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
}));

const MESSAGE: MessageResponse = {
  id: '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
  conversationId: '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65',
  author: { kind: 'CONSUMER', id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10', name: null },
  content: 'Bom dia',
  attachments: [],
  sentAt: new Date(2026, 9, 5, 14, 30).toISOString(),
};

function messageAt(id: string, sentAt: Date): MessageResponse {
  return { ...MESSAGE, id, content: id, sentAt: sentAt.toISOString() };
}

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listConversations).mockReset();
  vi.mocked(listMessages).mockReset();
  vi.mocked(sendMessage).mockReset();
});

afterEach(() => {
  cleanup();
  queryClient.clear();
});

describe('useConversations', () => {
  it('loads the conversations of the ticket and exposes them', async () => {
    vi.mocked(listConversations).mockResolvedValue([]);

    const { result } = renderHook(() => useConversations('t1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listConversations).toHaveBeenCalledWith('t1');
    expect(result.current.data).toEqual([]);
  });

  it('does not call the API without a ticket id', () => {
    const { result } = renderHook(() => useConversations(''), { wrapper });

    expect(listConversations).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('useMessages', () => {
  it('loads the first page of messages and exposes it', async () => {
    vi.mocked(listMessages).mockResolvedValue({ data: [MESSAGE], nextCursor: null });

    const { result } = renderHook(() => useMessages('c1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listMessages).toHaveBeenCalledWith('c1', { cursor: undefined });
    expect(result.current.data?.pages).toEqual([{ data: [MESSAGE], nextCursor: null }]);
  });

  it('reports a next page while the cursor is set and fetches it with that cursor', async () => {
    vi.mocked(listMessages)
      .mockResolvedValueOnce({ data: [MESSAGE], nextCursor: 'n1' })
      .mockResolvedValueOnce({ data: [], nextCursor: null });

    const { result } = renderHook(() => useMessages('c1'), { wrapper });

    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await result.current.fetchNextPage();

    expect(listMessages).toHaveBeenLastCalledWith('c1', { cursor: 'n1' });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  });

  it('reports no next page when the cursor is null', async () => {
    vi.mocked(listMessages).mockResolvedValue({ data: [MESSAGE], nextCursor: null });

    const { result } = renderHook(() => useMessages('c1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('does not call the API without a conversation id', () => {
    const { result } = renderHook(() => useMessages(''), { wrapper });

    expect(listMessages).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('uses a 60s safety poll when live and 15s polling when not live', () => {
    expect(MESSAGES_POLL_MS).toBe(15_000);
    expect(MESSAGES_SAFETY_POLL_MS).toBe(60_000);
  });
});

describe('flattenMessages', () => {
  it('joins the pages and orders the messages oldest first', () => {
    const older = messageAt('a0000000-0000-4000-8000-000000000001', new Date(2026, 9, 5, 9));
    const middle = messageAt('a0000000-0000-4000-8000-000000000002', new Date(2026, 9, 5, 12));
    const newest = messageAt('a0000000-0000-4000-8000-000000000003', new Date(2026, 9, 5, 18));

    const flat = flattenMessages([{ data: [newest, middle] }, { data: [older] }]);

    expect(flat.map((message) => message.id)).toEqual([older.id, middle.id, newest.id]);
  });

  it('returns an empty list when there are no pages', () => {
    expect(flattenMessages(undefined)).toEqual([]);
  });
});

describe('useSendMessage', () => {
  it('sends the content to the conversation and invalidates its messages', async () => {
    vi.mocked(sendMessage).mockResolvedValue(MESSAGE);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useSendMessage('c1'), { wrapper });
    result.current.mutate('Olá');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(sendMessage).toHaveBeenCalledWith('c1', { content: 'Olá' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: conversationKeys.messages('c1') });
  });
});
