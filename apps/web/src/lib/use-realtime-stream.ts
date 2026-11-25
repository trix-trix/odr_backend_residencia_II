import { useEffect, useRef, useState } from 'react';

import { RealtimeEvent } from '@residencia/contracts';

const MAX_RECONNECT_MS = 10_000;
const MAX_CONSECUTIVE_FAILURES = 5;
const PERMANENT_CLOSE_CODES = new Set([1008, 4401, 4403, 4404]);

export interface RealtimeStreamOptions {
  enabled: boolean;
  key: string;
  path: string | null;
  onReady: () => void;
  onEvent: (event: RealtimeEvent) => void;
}

export function useRealtimeStream({ enabled, key, path, onReady, onEvent }: RealtimeStreamOptions) {
  const available = enabled && typeof WebSocket !== 'undefined' && path !== null;
  const [state, setState] = useState({ key: '', live: false });
  const handlers = useRef({ onReady, onEvent });
  useEffect(() => {
    handlers.current = { onReady, onEvent };
  });

  useEffect(() => {
    if (!available || !path) return;
    let stopped = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let delay = 1000;
    let failures = 0;

    const connect = () => {
      if (stopped) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}${path}`);
      let scheduled = false;

      const reconnect = (code?: number) => {
        if (stopped) return;
        setState({ key, live: false });
        if (code !== undefined && PERMANENT_CLOSE_CODES.has(code)) {
          stopped = true;
          if (reconnectTimer) clearTimeout(reconnectTimer);
          return;
        }
        if (scheduled) return;
        scheduled = true;
        failures += 1;
        if (failures > MAX_CONSECUTIVE_FAILURES) {
          stopped = true;
          return;
        }
        reconnectTimer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, MAX_RECONNECT_MS);
      };

      socket.onmessage = (event) => {
        try {
          const parsed = RealtimeEvent.safeParse(JSON.parse(String(event.data)));
          if (!parsed.success) return;
          if (parsed.data.type === 'ready') {
            failures = 0;
            delay = 1000;
            setState({ key, live: true });
            handlers.current.onReady();
          } else {
            handlers.current.onEvent(parsed.data);
          }
        } catch {
          // Ignore malformed frames and keep the stream alive.
        }
      };
      socket.onclose = (event) => {
        reconnect((event as Partial<CloseEvent> | undefined)?.code);
      };
      socket.onerror = () => {
        reconnect();
      };
    };

    connect();
    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [available, key, path]);

  return { live: available && state.key === key && state.live };
}
