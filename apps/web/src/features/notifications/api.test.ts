import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationPage, NotificationResponse, UnreadCountResponse } from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('notifications api', () => {
  it('listNotifications reads the list with no filters when none are given', async () => {
    await listNotifications();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/notifications',
        query: { page: undefined, pageSize: undefined, unread: undefined },
        schema: NotificationPage,
      }),
    );
  });

  it('listNotifications passes the page, page size and unread filter through', async () => {
    await listNotifications({ page: 2, pageSize: 10, unread: true });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/notifications',
        query: { page: 2, pageSize: 10, unread: true },
        schema: NotificationPage,
      }),
    );
  });

  it('getUnreadCount reads the unread-count route', async () => {
    await getUnreadCount();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/notifications/unread-count',
        schema: UnreadCountResponse,
      }),
    );
  });

  it('markNotificationRead posts to the encoded read route of one notification', async () => {
    await markNotificationRead('n1');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/notifications/n1/read',
        method: 'POST',
        schema: NotificationResponse,
      }),
    );
  });

  it('markNotificationRead encodes the id in the path', async () => {
    await markNotificationRead('a/b c');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/notifications/a%2Fb%20c/read' }),
    );
  });

  it('markAllNotificationsRead posts to the read-all route and reads no body', async () => {
    await markAllNotificationsRead();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/notifications/read-all', method: 'POST' }),
    );
    expect(apiRequestMock.mock.calls[0]?.[0]).not.toHaveProperty('schema');
  });
});
