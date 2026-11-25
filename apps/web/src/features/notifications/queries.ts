import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { NotificationQuery } from '@residencia/contracts';

import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './api';

/** How often the unread badge refreshes; a live channel replaces it later. */
export const UNREAD_POLL_MS = 60_000;

type ListQuery = Partial<Pick<NotificationQuery, 'page' | 'pageSize' | 'unread'>>;

export const notificationKeys = {
  all: ['notifications'] as const,
  list: (query?: ListQuery) => ['notifications', 'list', query ?? {}] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
};

export function useNotifications(query?: ListQuery) {
  return useQuery({
    queryKey: notificationKeys.list(query),
    queryFn: () => listNotifications(query),
  });
}

/** `enabled` keeps a visitor, who has no notifications, from calling the API. */
export function useUnreadCount(enabled: boolean, { live = false }: { live?: boolean } = {}) {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: getUnreadCount,
    enabled,
    refetchInterval: live ? false : UNREAD_POLL_MS,
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}
