import {
  NotificationPage,
  NotificationResponse,
  UnreadCountResponse,
  type NotificationQuery,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

// The contracts define the shapes but not the paths. These are an assumption until the API
// implements them.

export function listNotifications(
  query: Partial<Pick<NotificationQuery, 'page' | 'pageSize' | 'unread'>> = {},
): Promise<NotificationPage> {
  return apiRequest({
    path: '/api/notifications',
    query: { page: query.page, pageSize: query.pageSize, unread: query.unread },
    schema: NotificationPage,
  });
}

export function getUnreadCount(): Promise<UnreadCountResponse> {
  return apiRequest({ path: '/api/notifications/unread-count', schema: UnreadCountResponse });
}

export function markNotificationRead(id: string): Promise<NotificationResponse> {
  return apiRequest({
    path: `/api/notifications/${encodeURIComponent(id)}/read`,
    method: 'POST',
    schema: NotificationResponse,
  });
}

export function markAllNotificationsRead(): Promise<void> {
  return apiRequest({ path: '/api/notifications/read-all', method: 'POST' });
}
