import { useQueryClient } from '@tanstack/react-query';

import type { AccountResponse } from '@residencia/contracts';

import { selectedCompany } from '@/lib/company';
import { useRealtimeStream } from '@/lib/use-realtime-stream';

import { notificationKeys } from './queries';

export function useNotificationStream(account: Pick<AccountResponse, 'kind' | 'id'> | null) {
  const queryClient = useQueryClient();
  const slug = selectedCompany();
  const key = account && slug ? `${account.kind}:${account.id}:${slug}` : '';
  const path = account && slug ? `/api/ws/notifications?company=${encodeURIComponent(slug)}` : null;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
  };

  return useRealtimeStream({
    enabled: Boolean(account && slug),
    key,
    path,
    onReady: invalidate,
    onEvent: (event) => {
      if (event.type === 'notification.created') invalidate();
    },
  });
}
