import type { MessageResponse } from '@residencia/contracts';
import type { FastifyInstance } from 'fastify';

import type { EnqueuedNotification } from '../notifications/outbox';
import { collectEnqueuedNotifications } from '../notifications/outbox';
import { type Executor, withCompany } from '../../db';

export const conversationChannel = (companyId: string, conversationId: string) =>
  `company:${companyId}:conversation:${conversationId}`;

export const notificationChannel = (
  companyId: string,
  recipient: EnqueuedNotification['recipient'],
) => `company:${companyId}:account:${recipient.kind}:${recipient.id}`;

export async function publishConversationMessage(
  app: FastifyInstance,
  companyId: string,
  ticketId: string,
  conversationId: string,
  message: MessageResponse,
) {
  try {
    await app.topic.publish(conversationChannel(companyId, conversationId), {
      type: 'message.created',
      ticketId,
      conversationId,
      message,
    });
  } catch (error) {
    app.log.warn({ err: error }, 'Could not publish conversation message');
  }
}

export async function publishNotification(
  app: FastifyInstance,
  companyId: string,
  notice: EnqueuedNotification,
) {
  try {
    await app.topic.publish(notificationChannel(companyId, notice.recipient), {
      type: 'notification.created',
      notificationId: notice.id,
      ticketId: notice.ticketId,
    });
  } catch (error) {
    app.log.warn({ err: error }, 'Could not publish notification');
  }
}

/** Publishes notifications only after the company transaction has committed successfully. */
export async function withPublishedNotifications<T>(
  app: FastifyInstance,
  companyId: string,
  operation: (tx: Executor) => Promise<T>,
): Promise<T> {
  const collected = await collectEnqueuedNotifications(() =>
    withCompany(app.db, companyId, operation),
  );
  await Promise.all(
    collected.notifications.map((notice) => publishNotification(app, companyId, notice)),
  );
  return collected.result;
}
