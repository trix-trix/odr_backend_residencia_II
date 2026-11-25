import { httpErrors } from '@fastify/sensible';
import { IdParam, RealtimeEvent } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { withCompany } from '../../db';
import { conversation, ticket } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { canReadTicket } from '../tickets/access';
import { conversationChannel, notificationChannel } from './publish';

const OPEN = 1;

export const realtimeRoutes: FastifyPluginAsyncZod = async (app) => {
  const active = new Map<WebSocket, { cleanup: () => void }>();
  app.addHook('onClose', async () => {
    for (const [socket, state] of active) {
      state.cleanup();
      socket.terminate();
    }
    active.clear();
  });

  const attach = async (socket: WebSocket, channel: string, companySlug: string) => {
    let closed = false;
    const listener = (rawPayload: string) => {
      if (socket.readyState === OPEN) socket.send(rawPayload);
    };
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      active.delete(socket);
      void app.topic.unsubscribe(channel, listener).catch((error: unknown) => {
        app.log.warn({ err: error }, 'Could not unsubscribe WebSocket');
      });
    };
    const timer = setInterval(() => {
      if (socket.readyState === OPEN) socket.ping();
    }, 30_000);
    active.set(socket, { cleanup });
    socket.on('close', cleanup);
    socket.on('error', cleanup);
    try {
      await app.topic.subscribe(channel, listener);
      if (socket.readyState !== OPEN) {
        await app.topic.unsubscribe(channel, listener);
        return;
      }
      const ready = RealtimeEvent.parse({ type: 'ready', companySlug });
      socket.send(JSON.stringify(ready));
    } catch (error) {
      cleanup();
      app.log.warn({ err: error }, 'Could not subscribe WebSocket');
      socket.close(1011, 'Realtime unavailable');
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
          const [found] = await tx
            .select({ conversation, ticket })
            .from(conversation)
            .innerJoin(ticket, eq(ticket.id, conversation.ticketId))
            .where(eq(conversation.id, request.params.id));
          if (!found || !canReadTicket(account, found.ticket)) {
            throw httpErrors.notFound('Conversation not found');
          }
        });
      },
    },
    async (socket, request) => {
      const company = companyOf(request);
      await attach(socket, conversationChannel(company.id, request.params.id), company.slug);
    },
  );

  app.get(
    '/api/ws/notifications',
    { websocket: true, config: { company: 'query' } },
    async (socket, request) => {
      const company = companyOf(request);
      const account = accountOf(request);
      await attach(
        socket,
        notificationChannel(company.id, { kind: account.kind, id: account.id }),
        company.slug,
      );
    },
  );
};
