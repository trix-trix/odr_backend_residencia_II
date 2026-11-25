// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { notificationKeys } from './queries';
import { useNotificationStream } from './use-notification-stream';

class MockSocket {
  static instances: MockSocket[] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event?: { code?: number }) => void) | null = null;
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

  close(code?: number) {
    this.closeCalls += 1;
    this.onclose?.(code === undefined ? undefined : { code });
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const consumerOne = { kind: 'CONSUMER' as const, id: 'consumer-1' };
const consumerTwo = { kind: 'CONSUMER' as const, id: 'consumer-2' };

describe('useNotificationStream', () => {
  it('connects for a signed-in account, invalidates on ready, and invalidates on events', async () => {
    const invalidate = vi.spyOn(client, 'invalidateQueries').mockResolvedValue();
    const { result } = renderHook(() => useNotificationStream(consumerOne), { wrapper });
    const socket = MockSocket.instances[0];
    expect(socket?.url).toContain('/api/ws/notifications?company=test-company');

    socket?.sendEvent({ type: 'ready', companySlug: 'test-company' });
    await waitFor(() => expect(result.current.live).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.all });

    socket?.sendEvent({
      type: 'notification.created',
      notificationId: '9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76',
      ticketId: null,
    });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('reconnects cleanly when switching accounts and closes on permanent rejection', () => {
    vi.useFakeTimers();
    const { rerender } = renderHook(
      ({ account }: { account: { kind: 'CONSUMER' | 'EMPLOYEE'; id: string } | null }) =>
        useNotificationStream(account),
      { initialProps: { account: consumerOne }, wrapper },
    );
    expect(MockSocket.instances).toHaveLength(1);
    const first = MockSocket.instances[0]!;

    rerender({ account: consumerTwo });
    expect(first.closeCalls).toBe(1);
    expect(MockSocket.instances).toHaveLength(2);

    act(() => {
      MockSocket.instances[1]?.onclose?.({ code: 4401 });
      vi.advanceTimersByTime(15_000);
    });
    expect(MockSocket.instances).toHaveLength(2);
  });

  it('does not connect without an account and closes on cleanup', () => {
    const { unmount } = renderHook(() => useNotificationStream(null), { wrapper });
    expect(MockSocket.instances).toHaveLength(0);
    unmount();
  });
});
