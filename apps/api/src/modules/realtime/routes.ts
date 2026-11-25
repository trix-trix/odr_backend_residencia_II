import { httpErrors } from '@fastify/sensible';
import { IdParam, RealtimeEvent } from '@residencia/contracts';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { registerSessionSocket, sessionRedisKey } from '../../plugins/session';
import { currentAccount } from '../auth/current-account';
import { findReadableConversation } from '../conversations/routes';
import { conversationChannel, notificationChannel } from './publish';

const OPEN = 1;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;

export interface RealtimeRouteOptions {
  heartbeatIntervalMs?: number;
}

interface AttachOptions {
  socket: WebSocket;
  channel: string;
  companySlug: string;
  sessionId: string;
  validate: () => Promise<{ code: number; reason: string } | null>;
}

export const realtimeRoutes: FastifyPluginAsyncZod<RealtimeRouteOptions> = async (app, opts) => {
  const heartbeatIntervalMs = opts.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
  const active = new Map<WebSocket, { cleanup: () => void }>();
  app.addHook('onClose', async () => {
    for (const [socket, state] of [...active]) {
      state.cleanup();
      socket.terminate();
    }
    active.clear();
  });

  const attach = async ({ socket, channel, companySlug, sessionId, validate }: AttachOptions) => {
    let closed = false;
    let subscribed = false;
    let checking = false;
    let isAlive = true;
    let unregisterSession = () => {};

    const isClosed = () => closed || socket.readyState !== OPEN;
    const listener = (rawPayload: string) => {
      if (socket.readyState === OPEN) socket.send(rawPayload);
    };
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      unregisterSession();
      active.delete(socket);
      if (subscribed) {
        void app.topic.unsubscribe(channel, listener).catch((error: unknown) => {
          app.log.warn({ err: error }, 'Could not unsubscribe WebSocket');
        });
      }
    };
    const closeSocket = (code: number, reason: string) => {
      cleanup();
      if (socket.readyState === OPEN) {
        socket.close(code, reason);
      }
    };

    const timer = setInterval(() => {
      if (isClosed()) return;
      if (!isAlive) {
        cleanup();
        socket.terminate();
        return;
      }
      isAlive = false;
      socket.ping();
      if (checking) return;
      checking = true;
      void (async () => {
        try {
          const rawSession = await app.redis.get(
            sessionRedisKey(app.config.session.namespace, sessionId),
          );
          if (isClosed()) return;
          if (rawSession === null) {
            closeSocket(4401, 'Session expired');
            return;
          }
          const failure = await validate();
          if (isClosed()) return;
          if (failure) {
            closeSocket(failure.code, failure.reason);
          }
        } catch (error) {
          app.log.warn({ err: error }, 'Could not revalidate WebSocket session');
        } finally {
          checking = false;
        }
      })();
    }, heartbeatIntervalMs);

    unregisterSession = registerSessionSocket(app, sessionId, closeSocket);
    active.set(socket, { cleanup });
    socket.on('pong', () => {
      isAlive = true;
    });
    socket.on('close', cleanup);
    socket.on('error', cleanup);

    try {
      await app.topic.subscribe(channel, listener);
      if (isClosed()) {
        await app.topic.unsubscribe(channel, listener);
        cleanup();
        return;
      }
      subscribed = true;
      const ready = RealtimeEvent.parse({ type: 'ready', companySlug });
      socket.send(JSON.stringify(ready));
    } catch (error) {
      cleanup();
      app.log.warn({ err: error }, 'Could not subscribe WebSocket');
      if (socket.readyState === OPEN) {
        socket.close(1011, 'Realtime unavailable');
      }
    }
  };

  app.get(
    '/api/ws/conversations/:id',
    {
      websocket: true,
      config: { company: 'query' },
      schema: { params: IdParam },
      preHandler: async (request) => {
        const account = accountOf(request);
        const companyId = companyOf(request).id;
        await withCompany(app.db, companyId, async (tx) => {
          const found = await findReadableConversation(tx, account, request.params.id);
          if (!found) {
            throw httpErrors.notFound('Conversation not found');
          }
        });
      },
    },
    async (socket, request) => {
      const company = companyOf(request);
      const account = accountOf(request);
      const conversationId = request.params.id;
      await attach({
        socket,
        channel: conversationChannel(company.id, conversationId),
        companySlug: company.slug,
        sessionId: request.session.sessionId,
        validate: async () => {
          const fresh = await currentAccount(app.db, account);
          if (!fresh) return { code: 4401, reason: 'Authentication required' };
          const allowed = await withCompany(app.db, company.id, (tx) =>
            findReadableConversation(tx, fresh, conversationId),
          );
          return allowed ? null : { code: 1008, reason: 'Conversation access revoked' };
        },
      });
    },
  );

  app.get(
    '/api/ws/notifications',
    { websocket: true, config: { company: 'query' } },
    async (socket, request) => {
      const company = companyOf(request);
      const account = accountOf(request);
      await attach({
        socket,
        channel: notificationChannel(company.id, { kind: account.kind, id: account.id }),
        companySlug: company.slug,
        sessionId: request.session.sessionId,
        validate: async () => {
          const fresh = await currentAccount(app.db, account);
          return fresh ? null : { code: 4401, reason: 'Authentication required' };
        },
      });
    },
  );
};
