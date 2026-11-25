import { EventEmitter } from 'node:events';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { realtimeRoutes } from '../../../src/modules/realtime/routes';

class FakeSocket extends EventEmitter {
  readyState = 1;
  pingCount = 0;
  terminateCount = 0;
  closeCalls: { code: number; reason: string }[] = [];
  sent: string[] = [];

  ping() {
    this.pingCount += 1;
  }

  send(payload: string) {
    this.sent.push(payload);
  }

  close(code = 1000, reason = '') {
    this.readyState = 3;
    this.closeCalls.push({ code, reason });
    this.emit('close');
  }

  terminate() {
    this.readyState = 3;
    this.terminateCount += 1;
    this.emit('close');
  }
}

describe('realtime heartbeat and pong timeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('terminates connections that miss a pong between pings', async () => {
    vi.useFakeTimers();

    const handlers = new Map<string, (socket: FakeSocket, request: unknown) => Promise<void>>();
    const app = {
      config: { session: { namespace: 'residencia:test:session' } },
      redis: { get: vi.fn(async () => '{"account":{}}') },
      db: {},
      log: { warn: vi.fn() },
      topic: {
        subscribe: vi.fn(async () => {}),
        unsubscribe: vi.fn(async () => {}),
      },
      addHook: vi.fn(),
      get: vi.fn(
        (
          path: string,
          _opts: unknown,
          handler: (socket: FakeSocket, req: unknown) => Promise<void>,
        ) => {
          handlers.set(path, handler);
        },
      ),
    };

    await realtimeRoutes(app as never, { heartbeatIntervalMs: 100 });
    const handler = handlers.get('/api/ws/notifications');
    expect(handler).toBeDefined();

    const socket = new FakeSocket();
    await handler!(socket, {
      company: { id: 'company-1', slug: 'demo' },
      account: { kind: 'CONSUMER', id: 'consumer-1', companyId: 'company-1' },
      session: { sessionId: 'sess-1' },
    });
    expect(socket.sent).toEqual(['{"type":"ready","companySlug":"demo"}']);

    // Tick 1 pings and awaits pong; responding keeps the socket alive.
    await vi.advanceTimersByTimeAsync(100);
    expect(socket.pingCount).toBe(1);
    expect(socket.terminateCount).toBe(0);
    socket.emit('pong');

    // Tick 2 pings again, now without a pong response before tick 3.
    await vi.advanceTimersByTimeAsync(100);
    expect(socket.pingCount).toBe(2);
    expect(socket.terminateCount).toBe(0);

    // Tick 3 detects the missing pong and terminates the socket.
    await vi.advanceTimersByTimeAsync(100);
    expect(socket.terminateCount).toBe(1);
  });
});
