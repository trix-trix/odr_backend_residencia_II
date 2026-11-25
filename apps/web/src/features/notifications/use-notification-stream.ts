import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { RealtimeEvent } from '@residencia/contracts';

import { selectedCompany } from '@/lib/company';

import { notificationKeys } from './queries';

const MAX_RECONNECT_MS = 10_000;

export function useNotificationStream(enabled: boolean) {
  const queryClient = useQueryClient();
  const slug = selectedCompany();
  const available = enabled && typeof WebSocket !== 'undefined' && Boolean(slug);
  const key = `${enabled}:${slug ?? ''}`;
  const [state, setState] = useState({ key: '', live: false });

  useEffect(() => {
    if (!available || !slug) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    const connect = () => {
      if (stopped) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(
        `${protocol}//${window.location.host}/api/ws/notifications?company=${encodeURIComponent(slug)}`,
      );
      let scheduled = false;
      const reconnect = () => {
        setState({ key, live: false });
        if (stopped || scheduled) return;
        scheduled = true;
        reconnectTimer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, MAX_RECONNECT_MS);
      };
      socket.onmessage = (event) => {
        try {
          const parsed = RealtimeEvent.safeParse(JSON.parse(String(event.data)));
          if (!parsed.success) return;
          if (parsed.data.type === 'ready') {
            setState({ key, live: true });
            delay = 1000;
          } else if (parsed.data.type === 'notification.created') {
            void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
          }
        } catch {
          // Ignore malformed frames and keep the stream alive.
        }
      };
      socket.onclose = reconnect;
      socket.onerror = reconnect;
    };
    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [available, enabled, key, queryClient, slug]);

  return { live: available && state.key === key && state.live };
}
