// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { NotificationPage, NotificationResponse } from '@residencia/contracts';

import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './api';
import {
  notificationKeys,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from './queries';

vi.mock('./api', () => ({
  listNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markNotificationRead: vi.fn(),
  markAllNotificationsRead: vi.fn(),
}));

const NOTIFICATION: NotificationResponse = {
  id: '9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76',
  type: 'NEW_MESSAGE',
  ticketId: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
  content: 'Você recebeu uma nova mensagem.',
  readAt: null,
  createdAt: new Date(2026, 9, 5, 14, 30).toISOString(),
};

const PAGE: NotificationPage = {
  data: [NOTIFICATION],
  pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
};

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listNotifications).mockReset();
  vi.mocked(getUnreadCount).mockReset();
  vi.mocked(markNotificationRead).mockReset();
  vi.mocked(markAllNotificationsRead).mockReset();
});

afterEach(cleanup);

describe('notifications queries', () => {
  it('useNotifications lists with the given query and exposes the page', async () => {
    vi.mocked(listNotifications).mockResolvedValue(PAGE);

    const { result } = renderHook(() => useNotifications({ page: 2 }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listNotifications).toHaveBeenCalledWith({ page: 2 });
    expect(result.current.data).toEqual(PAGE);
  });

  it('useUnreadCount reads the count when enabled', async () => {
    vi.mocked(getUnreadCount).mockResolvedValue({ count: 3 });

    const { result } = renderHook(() => useUnreadCount(true), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(getUnreadCount).toHaveBeenCalled();
    expect(result.current.data).toEqual({ count: 3 });
  });

  it('useUnreadCount does not call the API when disabled', () => {
    const { result } = renderHook(() => useUnreadCount(false), { wrapper });

    expect(getUnreadCount).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('useMarkNotificationRead marks the notification and invalidates the notification queries', async () => {
    vi.mocked(markNotificationRead).mockResolvedValue(NOTIFICATION);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useMarkNotificationRead(), { wrapper });
    result.current.mutate('n1');

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(markNotificationRead).toHaveBeenCalled();
    expect(vi.mocked(markNotificationRead).mock.calls[0]?.[0]).toBe('n1');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.all });
  });

  it('useMarkAllNotificationsRead marks everything and invalidates the notification queries', async () => {
    vi.mocked(markAllNotificationsRead).mockResolvedValue(undefined);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useMarkAllNotificationsRead(), { wrapper });
    result.current.mutate();

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(markAllNotificationsRead).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationKeys.all });
  });
});
