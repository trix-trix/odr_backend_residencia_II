import { httpErrors } from '@fastify/sensible';
import {
  AiStatusResponse,
  ComplaintAssistRequest,
  ComplaintAssistResponse,
  IdParam,
  TicketAiReplyDraftRequest,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
} from '@residencia/contracts';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type AiClient, type TicketContext, aiUnavailable, guardAiClient } from '../../ai';
import { type Executor, withCompany } from '../../db';
import {
  type Mediation,
  type Ticket,
  category,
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
import { rateLimit } from '../../plugins/rate-limit';
import { type Account, can } from '../auth/account';
import { ACTIVE_MEDIATION } from '../mediation/mediations';
import { canReadTicket } from '../tickets/access';
import { type AiResolution, aiClientFor } from './settings';

// Optional AI assistance. Every answer is a suggestion for a person to review: nothing here
// changes a chamado, sends a message or files anything. The provider call runs outside any
// transaction, after the context is read, so a slow model never holds a database connection.

/** How many of a chamado's latest messages a summary or draft sees. */
const CONTEXT_MESSAGES = 20;

async function readableContext(
  tx: Executor,
  account: Account,
  id: string,
): Promise<{ ticket: Ticket; mediation: Mediation | undefined; context: TicketContext }> {
  const [found] = await tx
    .select({ ticket, categoryName: category.name })
    .from(ticket)
    .innerJoin(category, eq(category.id, ticket.categoryId))
    .where(eq(ticket.id, id));
  if (!found || !canReadTicket(account, found.ticket)) {
    throw httpErrors.notFound('Ticket not found');
  }
  const events = await tx
    .select({
      kind: ticketEvent.kind,
      actorKind: ticketEvent.actorKind,
      note: ticketEvent.note,
      occurredAt: ticketEvent.occurredAt,
    })
    .from(ticketEvent)
    .where(eq(ticketEvent.ticketId, id))
    .orderBy(asc(ticketEvent.occurredAt), asc(ticketEvent.id));
  const latestMessages = await tx
    .select({
      authorKind: message.authorKind,
      authorId: message.authorId,
      content: message.content,
      sentAt: message.sentAt,
    })
    .from(message)
    .innerJoin(conversation, eq(conversation.id, message.conversationId))
    .where(eq(conversation.ticketId, id))
    .orderBy(desc(message.sentAt), desc(message.id))
    .limit(CONTEXT_MESSAGES);
  const [latestMediation] = await tx
    .select()
    .from(mediation)
    .where(eq(mediation.ticketId, id))
    .orderBy(desc(mediation.createdAt), desc(mediation.id))
    .limit(1);
  const t = found.ticket;
  const [consumerRow] = await tx
    .select({ name: consumer.name })
    .from(consumer)
    .where(eq(consumer.id, t.consumerId));
  const employeeIds = [
    ...new Set(
      [
        t.assigneeId,
        latestMediation?.mediatorId ?? null,
        ...latestMessages.map((m) => (m.authorKind === 'EMPLOYEE' ? m.authorId : null)),
      ].filter((value): value is string => value !== null),
    ),
  ];
  const employeeRows =
    employeeIds.length > 0
      ? await tx
          .select({ name: employee.name })
          .from(employee)
          .where(inArray(employee.id, employeeIds))
      : [];
  const knownNames = [
    ...new Set(
      [consumerRow?.name, ...employeeRows.map((row) => row.name)]
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value)),
    ),
  ];
  return {
    ticket: t,
    mediation: latestMediation,
    context: {
      type: t.type,
      status: t.status,
      priority: t.priority,
      categoryName: found.categoryName,
      problem: t.problem,
      details: t.details,
      proposedSolution: t.proposedSolution,
      resolutionPath: t.resolutionPath,
      createdAt: t.createdAt,
      events,
      messages: latestMessages
        .reverse()
        .map(({ authorKind, content, sentAt }) => ({ authorKind, content, sentAt })),
      mediationStatus: latestMediation?.status ?? null,
      knownNames,
    },
  };
}

/** The conversation rule for staff: whoever may answer the consumer may ask for a draft. */
function mayReply(account: Account, found: Ticket, running: Mediation | undefined): boolean {
  const active = running && ACTIVE_MEDIATION.includes(running.status) ? running : undefined;
  return (
    (can(account, 'TICKET_RESPOND') &&
      (found.assigneeId === account.id || can(account, 'TICKET_ASSIGN'))) ||
    (can(account, 'MEDIATION_CONDUCT') && active?.mediatorId === account.id)
  );
}

export const aiRoutes: FastifyPluginAsyncZod<AiResolution> = async (app, resolution) => {
  // The client is the request's company's, resolved once per request. Failures log a reason code
  // only: prompts, responses and keys stay out of the logs.
  const clients = new WeakMap<FastifyRequest, AiClient>();
  const clientOf = async (request: FastifyRequest): Promise<AiClient> => {
    let client = clients.get(request);
    if (!client) {
      const resolved = await aiClientFor(app, companyOf(request).id, resolution);
      client = guardAiClient(resolved, (failure) =>
        request.log.warn({ ai: failure }, 'AI provider request failed'),
      );
      clients.set(request, client);
    }
    return client;
  };
  const requireEnabled = async (request: FastifyRequest) => {
    if (!(await clientOf(request)).enabled) throw aiUnavailable();
  };
  const requireEmployee = async (request: FastifyRequest) => {
    if (accountOf(request).kind !== 'EMPLOYEE') {
      throw httpErrors.forbidden('Only staff use this assistance');
    }
  };
  // One bucket per account for every AI call: each may cost a provider request.
  const limit = rateLimit(app, { name: 'ai', max: app.config.ai.rateLimit, windowSeconds: 60 });

  app.get(
    '/api/ai/status',
    { schema: { response: { 200: AiStatusResponse } } },
    async (request) => {
      const ai = await clientOf(request);
      return { enabled: ai.enabled, provider: ai.provider };
    },
  );

  app.post(
    '/api/ai/complaint-assist',
    {
      config: { access: { permission: 'TICKET_SUBMIT' } },
      preHandler: [requireEnabled, limit],
      schema: { body: ComplaintAssistRequest, response: { 200: ComplaintAssistResponse } },
    },
    async (request) => {
      const categories = await withCompany(app.db, companyOf(request).id, (tx) =>
        tx
          .select({ id: category.id, name: category.name, description: category.description })
          .from(category)
          .where(eq(category.enabled, true))
          .orderBy(asc(category.name), asc(category.id)),
      );
      const account = accountOf(request);
      const ai = await clientOf(request);
      return ai.complaintAssist({
        problem: request.body.problem,
        request: request.body.request || undefined,
        categories,
        knownNames: account.name ? [account.name] : [],
      });
    },
  );

  app.post(
    '/api/tickets/:id/ai/summary',
    {
      preHandler: [requireEnabled, requireEmployee, limit],
      schema: { params: IdParam, response: { 200: TicketAiSummaryResponse } },
    },
    async (request) => {
      const { context } = await withCompany(app.db, companyOf(request).id, (tx) =>
        readableContext(tx, accountOf(request), request.params.id),
      );
      return (await clientOf(request)).summarize(context);
    },
  );

  app.post(
    '/api/tickets/:id/ai/reply-draft',
    {
      preHandler: [requireEnabled, requireEmployee, limit],
      schema: {
        params: IdParam,
        body: TicketAiReplyDraftRequest,
        response: { 200: TicketAiReplyDraftResponse },
      },
    },
    async (request) => {
      const account = accountOf(request);
      const found = await withCompany(app.db, companyOf(request).id, (tx) =>
        readableContext(tx, account, request.params.id),
      );
      if (!mayReply(account, found.ticket, found.mediation)) {
        throw httpErrors.forbidden('Only the staff working the case reply to the consumer');
      }
      if (found.ticket.status === 'CLOSED') throw httpErrors.conflict('This chamado is closed');
      return (await clientOf(request)).replyDraft(found.context, request.body.tone);
    },
  );
};
