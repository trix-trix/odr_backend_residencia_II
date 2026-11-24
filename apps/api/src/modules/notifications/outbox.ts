import { randomUUID } from 'node:crypto';

import type { NotificationType } from '@residencia/contracts';

import type { Executor } from '../../db';
import { notification, notificationOutbox } from '../../db/schema';

export type NotificationRecipient =
  { kind: 'CONSUMER'; id: string } | { kind: 'EMPLOYEE'; id: string };

export interface NotifyInput {
  recipient: NotificationRecipient;
  ticketId: string | null;
  type: NotificationType;
  /** Shown in-app and used as the e-mail body. Carries no sensitive data: the client opens the ticket. */
  content: string;
  /** E-mail subject; a per-type default is used when omitted. */
  subject?: string;
}

const DEFAULT_SUBJECT: Record<NotificationType, string> = {
  STATUS_CHANGED: 'Atualização do seu chamado',
  NEW_MESSAGE: 'Nova mensagem no seu chamado',
  MEDIATION_STARTED: 'Mediação iniciada',
  AGREEMENT_PENDING: 'Acordo pendente',
  MISSING_TOP_LEVEL_ALERT: 'Aviso',
  EMAIL_DELIVERY_FAILED: 'Falha no envio de e-mail',
};

/**
 * Records a notification in the same transaction as the change that triggered it: an in-app row the
 * recipient reads (synchronous, unchanged) and a `notification_outbox` row a background worker turns
 * into an e-mail (see modules/notifications/dispatch.ts). Both share the transaction, so a rolled-back
 * action leaves neither behind.
 */
export async function enqueueNotification(
  tx: Executor,
  companyId: string,
  now: Date,
  input: NotifyInput,
): Promise<void> {
  const { recipient, ticketId, type, content } = input;
  await tx.insert(notification).values({
    id: randomUUID(),
    version: 0,
    companyId,
    consumerId: recipient.kind === 'CONSUMER' ? recipient.id : null,
    employeeId: recipient.kind === 'EMPLOYEE' ? recipient.id : null,
    ticketId,
    type,
    content,
    createdAt: now,
  });
  await tx.insert(notificationOutbox).values({
    id: randomUUID(),
    version: 0,
    companyId,
    channel: 'EMAIL',
    recipientKind: recipient.kind,
    recipientId: recipient.id,
    ticketId,
    type,
    subject: input.subject ?? DEFAULT_SUBJECT[type],
    body: content,
    status: 'PENDING',
    attempts: 0,
    createdAt: now,
  });
}
