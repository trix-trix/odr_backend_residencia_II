import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  ConversationList,
  IDEMPOTENCY_HEADER_KEY,
  IdempotencyHeaders,
  IdParam,
  MessagePage,
  MessageQuery,
  MessageResponse,
  SendMessageRequest,
} from '@residencia/contracts';
import { and, asc, desc, eq, inArray, isNull, lt, max, or } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Executor, withCompany } from '../../db';
import {
  type Attachment,
  type Conversation,
  type Message,
  attachment,
  consumer,
  conversation,
  employee,
  mediation,
  message,
  ticket,
  ticketEvent,
} from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { type Account, can } from '../auth/account';
import { toResponse as attachmentResponse } from '../attachments/routes';
import { type NotificationRecipient, enqueueNotification } from '../notifications/outbox';
import { ACTIVE_MEDIATION } from '../mediation/mediations';
import { canReadTicket } from '../tickets/access';
import { publishConversationMessage, publishNotification } from '../realtime/publish';

// A chamado's conversations follow the chamado: whoever may read it reads them, and anyone else
// is told they do not exist. Messages are immutable, so there is nothing to version.

const conversationResponse = (c: Conversation) => ({
  id: c.id,
  ticketId: c.ticketId,
  type: c.type,
  openedAt: c.openedAt.toISOString(),
  closedAt: c.closedAt?.toISOString() ?? null,
});

export async function findReadableConversation(tx: Executor, account: Account, id: string) {
  const [found] = await tx
    .select({ conversation, ticket })
    .from(conversation)
    .innerJoin(ticket, eq(ticket.id, conversation.ticketId))
    .where(eq(conversation.id, id));
  return found && canReadTicket(account, found.ticket) ? found : null;
}

async function readableConversation(tx: Executor, account: Account, id: string) {
  const found = await findReadableConversation(tx, account, id);
  if (!found) {
    throw httpErrors.notFound('Conversation not found');
  }
  return found;
}

/** The cursor is the last message of a page, `<sentAt ISO>|<id>`, base64url-encoded. */
const encodeCursor = (m: Message) =>
  Buffer.from(`${m.sentAt.toISOString()}|${m.id}`).toString('base64url');
function decodeCursor(cursor: string) {
  const [sentAt, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const at = new Date(sentAt ?? '');
  if (!id || Number.isNaN(at.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) {
    throw httpErrors.badRequest('Invalid cursor');
  }
  return { at, id };
}

/** Messages with their authors' names and confirmed files, in the order given. */
async function messageResponses(tx: Executor, rows: Message[]): Promise<MessageResponse[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((m) => m.id);
  const files = await tx
    .select()
    .from(attachment)
    .where(and(inArray(attachment.messageId, ids), eq(attachment.status, 'READY')))
    .orderBy(asc(attachment.uploadedAt));
  const filesOf = new Map<string, Attachment[]>();
  for (const file of files) {
    if (file.messageId) filesOf.set(file.messageId, [...(filesOf.get(file.messageId) ?? []), file]);
  }
  const authorIds = (kind: 'EMPLOYEE' | 'CONSUMER') =>
    rows.flatMap((m) => (m.authorKind === kind && m.authorId ? [m.authorId] : []));
  const employeeIds = authorIds('EMPLOYEE');
  const consumerIds = authorIds('CONSUMER');
  const names = new Map<string, string | null>([
    ...(employeeIds.length > 0
      ? await tx
          .select({ id: employee.id, name: employee.name })
          .from(employee)
          .where(inArray(employee.id, employeeIds))
      : []
    ).map((row): [string, string | null] => [row.id, row.name]),
    ...(consumerIds.length > 0
      ? await tx
          .select({ id: consumer.id, name: consumer.name })
          .from(consumer)
          .where(inArray(consumer.id, consumerIds))
      : []
    ).map((row): [string, string | null] => [row.id, row.name]),
  ]);
  return rows.map((m) => ({
    id: m.id,
    conversationId: m.conversationId,
    author: {
      kind: m.authorKind,
      id: m.authorId,
      name: m.authorId ? (names.get(m.authorId) ?? null) : null,
    },
    content: m.content,
    attachments: (filesOf.get(m.id) ?? []).map(attachmentResponse),
    sentAt: m.sentAt.toISOString(),
  }));
}

/** A retried send replays the first message for a day; keys are per account. */
const REPLAY_SECONDS = 24 * 60 * 60;

export const conversationRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/tickets/:id/conversations',
    { schema: { params: IdParam, response: { 200: ConversationList } } },
    async (request) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      return withCompany(app.db, companyId, async (tx) => {
        const [found] = await tx.select().from(ticket).where(eq(ticket.id, request.params.id));
        if (!found || !canReadTicket(account, found)) {
          throw httpErrors.notFound('Ticket not found');
        }
        // The attendance conversation is opened the first time anyone looks, while the chamado
        // is open; the unique (ticket, type) makes concurrent first looks open only one.
        if (found.status !== 'CLOSED') {
          await tx
            .insert(conversation)
            .values({
              id: randomUUID(),
              version: 0,
              companyId,
              ticketId: found.id,
              type: 'ATTENDANCE',
              openedAt: new Date(),
            })
            .onConflictDoNothing({ target: [conversation.ticketId, conversation.type] });
        }
        const rows = await tx
          .select()
          .from(conversation)
          .where(eq(conversation.ticketId, found.id))
          .orderBy(asc(conversation.openedAt), asc(conversation.id));
        return rows.map(conversationResponse);
      });
    },
  );

  app.get(
    '/api/conversations/:id/messages',
    { schema: { params: IdParam, querystring: MessageQuery, response: { 200: MessagePage } } },
    async (request) => {
      const account = accountOf(request);
      const { cursor, pageSize } = request.query;
      const after = cursor ? decodeCursor(cursor) : null;
      return withCompany(app.db, companyOf(request).id, async (tx) => {
        const found = await readableConversation(tx, account, request.params.id);
        // Newest first: the first page is the latest messages, and the cursor reaches older ones.
        const rows = await tx
          .select()
          .from(message)
          .where(
            and(
              eq(message.conversationId, found.conversation.id),
              after
                ? or(
                    lt(message.sentAt, after.at),
                    and(eq(message.sentAt, after.at), lt(message.id, after.id)),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(message.sentAt), desc(message.id))
          .limit(pageSize + 1);
        const page = rows.slice(0, pageSize);
        const last = page.at(-1);
        return {
          data: await messageResponses(tx, page),
          nextCursor: rows.length > pageSize && last ? encodeCursor(last) : null,
        };
      });
    },
  );

  app.post(
    '/api/conversations/:id/messages',
    {
      schema: {
        params: IdParam,
        body: SendMessageRequest,
        headers: IdempotencyHeaders,
        response: { 200: MessageResponse, 201: MessageResponse },
      },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      if (request.body.attachmentIds.length > 0) {
        // Files are keyed to an existing message: send it, then upload to /api/messages/:id/attachments.
        throw httpErrors.badRequest('Attach files after the message is sent');
      }
      const key = request.headers[IDEMPOTENCY_HEADER_KEY]?.toLowerCase();
      const replayKey = key
        ? `${app.config.session.namespace}:message-key:${companyId}:${account.id}:${key}`
        : null;

      const sent = await withCompany(app.db, companyId, async (tx) => {
        const found = await readableConversation(tx, account, request.params.id);
        if (replayKey) {
          const previous = await app.redis.get(replayKey);
          if (previous) {
            const [row] = await tx.select().from(message).where(eq(message.id, previous));
            if (row) {
              return {
                replayed: true,
                row,
                notice: null,
                ticketId: found.ticket.id,
                conversationId: found.conversation.id,
              };
            }
          }
        }
        // The mediation running in this conversation, whose mediator speaks for the company here.
        const [running] =
          found.conversation.type === 'MEDIATION'
            ? await tx
                .select()
                .from(mediation)
                .where(
                  and(
                    eq(mediation.conversationId, found.conversation.id),
                    inArray(mediation.status, ACTIVE_MEDIATION),
                  ),
                )
            : [];
        const allowed =
          account.kind === 'CONSUMER'
            ? can(account, 'TICKET_REPLY')
            : (can(account, 'TICKET_RESPOND') &&
                (found.ticket.assigneeId === account.id || can(account, 'TICKET_ASSIGN'))) ||
              (can(account, 'MEDIATION_CONDUCT') && running?.mediatorId === account.id);
        if (!allowed) throw httpErrors.forbidden('Only the consumer and the assigned staff reply');
        if (found.conversation.closedAt !== null) {
          throw httpErrors.conflict('This conversation is closed');
        }
        if (found.ticket.status === 'CLOSED') throw httpErrors.conflict('This chamado is closed');

        // Strictly after the conversation's last message, so two sends in one millisecond still
        // read in the order they were sent.
        const [latest] = await tx
          .select({ at: max(message.sentAt) })
          .from(message)
          .where(eq(message.conversationId, found.conversation.id));
        const now = new Date(Math.max(Date.now(), (latest?.at?.getTime() ?? 0) + 1));
        const [row] = await tx
          .insert(message)
          .values({
            id: randomUUID(),
            version: 0,
            companyId,
            conversationId: found.conversation.id,
            authorKind: account.kind,
            authorId: account.id,
            content: request.body.content,
            sentAt: now,
          })
          .returning();
        if (!row) throw new Error('Message insert returned nothing');
        const ticketId = found.ticket.id;
        if (account.kind === 'EMPLOYEE') {
          // A staff reply is progress on the case; the consumer's own messages are not.
          await tx.insert(ticketEvent).values({
            id: randomUUID(),
            version: 0,
            companyId,
            ticketId,
            kind: 'REPLIED',
            actorKind: 'EMPLOYEE',
            actorId: account.id,
            occurredAt: now,
          });
          if (found.ticket.firstRespondedAt === null) {
            await tx
              .update(ticket)
              .set({ firstRespondedAt: now, updatedAt: now })
              .where(and(eq(ticket.id, ticketId), isNull(ticket.firstRespondedAt)));
          }
        }
        // Tell the other side: in a mediation that is its mediator. The text carries nothing from
        // the message itself.
        const staff = running?.mediatorId ?? found.ticket.assigneeId;
        const recipient: NotificationRecipient | null =
          account.kind === 'EMPLOYEE'
            ? { kind: 'CONSUMER', id: found.ticket.consumerId }
            : staff
              ? { kind: 'EMPLOYEE', id: staff }
              : null;
        const notice = recipient
          ? await enqueueNotification(tx, companyId, now, {
              recipient,
              ticketId,
              type: 'NEW_MESSAGE',
              content:
                account.kind === 'EMPLOYEE'
                  ? 'Você recebeu uma nova mensagem da empresa no seu chamado.'
                  : 'O consumidor enviou uma nova mensagem em um atendimento seu.',
            })
          : null;
        return { replayed: false, row, notice, ticketId, conversationId: found.conversation.id };
      });

      if (replayKey && !sent.replayed) {
        await app.redis.set(replayKey, sent.row.id, {
          expiration: { type: 'EX', value: REPLAY_SECONDS },
        });
      }
      const [response] = await withCompany(app.db, companyId, (tx) =>
        messageResponses(tx, [sent.row]),
      );
      if (!response) throw new Error('Message response missing');
      if (!sent.replayed) {
        await publishConversationMessage(
          app,
          companyId,
          sent.ticketId,
          sent.conversationId,
          response,
        );
        if (sent.notice) await publishNotification(app, companyId, sent.notice);
      }
      return reply.code(sent.replayed ? 200 : 201).send(response);
    },
  );
};
