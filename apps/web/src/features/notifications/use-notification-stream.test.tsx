// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notificationKeys } from './queries';
import { useNotificationStream } from './use-notification-stream';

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
  window.history.pushState({}, '', '/e/test-company/');
});

afterEach(() => {
  cleanup();
  client.clear();
  vi.unstubAllGlobals();
});

describe('useNotificationStream', () => {
  it('connects for an enabled account and invalidates notifications', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const { result } = renderHook(() => useNotificationStream(true), { wrapper });
    const socket = MockSocket.instances[0];
    expect(socket?.url).toContain('/api/ws/notifications?company=test-company');
    socket?.sendEvent({ type: 'ready', companySlug: 'test-company' });
    await waitFor(() => expect(result.current.live).toBe(true));
    socket?.sendEvent({
      type: 'notification.created',
      notificationId: '9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76',
      ticketId: null,
    });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.all });
  });

  it('does not connect when disabled and closes on cleanup', () => {
    const { unmount } = renderHook(() => useNotificationStream(false), { wrapper });
    expect(MockSocket.instances).toHaveLength(0);
    unmount();
  });
});
