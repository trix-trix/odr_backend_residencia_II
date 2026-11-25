// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { conversationKeys } from './queries';
import { useConversationStream } from './use-conversation-stream';
import { ticketKeys } from '@/features/tickets/queries';

class MockSocket {
  static instances: MockSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closeCalls = 0;
  url: string;

  constructor(url: string) {
    this.url = url;
    MockSocket.instances.push(this);
  }

  sendEvent(event: unknown) {
    this.onmessage?.({ data: JSON.stringify(event) });
  }

  close() {
    this.closeCalls += 1;
    this.onclose?.();
  }
}

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  client = new QueryClient();
  MockSocket.instances = [];
  vi.stubGlobal('WebSocket', MockSocket);
  window.history.pushState({}, '', '/e/test-company/reclamacoes');
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});

describe('useConversationStream', () => {
  it('marks the stream live and invalidates messages and ticket events', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const { result } = renderHook(() => useConversationStream('conversation-1', 'ticket-1'), {
      wrapper,
    });
    const socket = MockSocket.instances[0];
    expect(socket?.url).toContain('/api/ws/conversations/conversation-1?company=test-company');

    socket?.sendEvent({ type: 'ready', companySlug: 'test-company' });
    await waitFor(() => expect(result.current.live).toBe(true));
    socket?.sendEvent({
      type: 'message.created',
      ticketId: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
      conversationId: '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65',
      message: {
        id: '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
        conversationId: '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65',
        author: { kind: 'CONSUMER', id: null, name: null },
        content: 'Olá',
        attachments: [],
        sentAt: new Date().toISOString(),
      },
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: conversationKeys.messages('conversation-1'),
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ticketKeys.events('ticket-1') });
  });

  it('ignores malformed frames and closes without reconnecting on cleanup', async () => {
    const { result, unmount } = renderHook(
      () => useConversationStream('conversation-1', 'ticket-1'),
      { wrapper },
    );
    const socket = MockSocket.instances[0];
    socket?.onmessage?.({ data: '{bad json' });
    expect(result.current.live).toBe(false);
    unmount();
    expect(socket?.closeCalls).toBe(1);
    expect(MockSocket.instances).toHaveLength(1);
  });
});
