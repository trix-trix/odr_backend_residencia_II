import { createHash, randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  CreateTicketRequest,
  IDEMPOTENCY_HEADER_KEY,
  IdempotencyHeaders,
  IdParam,
  SubmitTicketResponse,
  TicketResponse,
  TicketPage,
  TicketListQuery,
  TicketEventList,
  detectOffensiveLanguage,
} from '@residencia/contracts';
import { and, asc, count, desc, eq, gte, ilike, lte, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { type Executor, isUniqueViolation, withCompany } from '../../db';
import { escapeLike } from '../../lib/like';
import { category, consumer, employee, sector, ticket, ticketEvent } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { rateLimit } from '../../plugins/rate-limit';
import { accessKeyForCode, hashVerifier } from '../auth/access-key';
import { type Account } from '../auth/account';
import { type EnqueuedNotification, enqueueNotification } from '../notifications/outbox';
import { publishNotification } from '../realtime/publish';
import { canReadTicket, readableTicketsCondition } from './access';
import { DEFAULT_FIRST_RESPONSE_DAYS, addCalendarDays, computeSlaStatus } from './sla';
import { generateTrackingCode, normalizeTrackingCode } from './tracking-code';
import { noteVisibleToConsumer } from './event-visibility';

const selection = {
  ticket,
  categoryName: category.name,
  sectorName: sector.name,
  assigneeName: employee.name,
};
export function queryTickets(tx: Executor) {
  return tx
    .select(selection)
    .from(ticket)
    .innerJoin(category, eq(category.id, ticket.categoryId))
    .leftJoin(sector, eq(sector.id, ticket.sectorId))
    .leftJoin(employee, eq(employee.id, ticket.assigneeId));
}
type Row = Awaited<ReturnType<typeof queryTickets>>[number];
export function response(row: Row): TicketResponse {
  const t = row.ticket;
  return {
    ...t,
    categoryName: row.categoryName,
    sectorName: row.sectorName,
    assignee: t.assigneeId ? { id: t.assigneeId, name: row.assigneeName, kind: 'EMPLOYEE' } : null,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    resolvedAt: t.resolvedAt?.toISOString() ?? null,
    closedAt: t.closedAt?.toISOString() ?? null,
    firstResponseDueAt: t.firstResponseDueAt.toISOString(),
    firstRespondedAt: t.firstRespondedAt?.toISOString() ?? null,
    consumerReplyDueAt: t.consumerReplyDueAt?.toISOString() ?? null,
    slaStatus: computeSlaStatus(t),
  };
}
export async function readable(tx: Executor, id: string, account: Account) {
  const [row] = await queryTickets(tx).where(eq(ticket.id, id));
  if (!row || !canReadTicket(account, row.ticket)) throw httpErrors.notFound('Ticket not found');
  return row;
}

export const ticketRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/api/tickets',
    {
      config: { access: { permission: 'TICKET_SUBMIT' } },
      schema: {
        body: CreateTicketRequest,
        headers: IdempotencyHeaders,
        response: { 201: SubmitTicketResponse },
      },
    },
    async (request, reply) => {
      const account = accountOf(request);
      if (account.kind !== 'CONSUMER')
        throw httpErrors.forbidden('Only consumers may file tickets');
      const companyId = companyOf(request).id;
      const input = request.body;
      const offensiveFields: Record<string, string> = {};
      for (const [field, text] of [
        ['problem', input.problem],
        ['details', input.details],
        ['proposedSolution', input.proposedSolution],
      ] as const) {
        if (!text) continue;
        const check = detectOffensiveLanguage(text);
        if (check.hasOffense) {
          offensiveFields[field] = check.warnings[0] ?? 'O texto contém linguagem ofensiva.';
        }
      }
      if (Object.keys(offensiveFields).length > 0) {
        throw Object.assign(
          httpErrors.badRequest(
            'O relato contém linguagem ofensiva ou ameaças. Revise o texto ou aprove a sugestão da IA antes de enviar.',
          ),
          { fieldErrors: offensiveFields },
        );
      }
      // The same UUID in another letter case is the same key.
      const key = request.headers[IDEMPOTENCY_HEADER_KEY]?.toLowerCase();
      const hash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const replay = async (tx: Executor, submissionKey: string) => {
        const [existing] = await queryTickets(tx).where(
          and(eq(ticket.consumerId, account.id), eq(ticket.submissionKey, submissionKey)),
        );
        if (!existing) return null;
        if (existing.ticket.submissionHash !== hash)
          throw httpErrors.conflict('Submission key already used');
        return response(existing);
      };
      let result: TicketResponse;
      let notice: EnqueuedNotification | null = null;
      try {
        const created = await withCompany(app.db, companyId, async (tx) => {
          if (account.anonymous) {
            // Serialize concurrent submissions by the same anonymous consumer so only one ticket lands.
            await tx.execute(
              sql`SELECT pg_advisory_xact_lock(hashtextextended(${`anonymous-ticket:${companyId}:${account.id}`}, 0))`,
            );
          }
          // Serialize retries for this account/key until the transaction commits.
          if (key) {
            await tx.execute(
              sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${companyId}:${account.id}:${key}`}, 0))`,
            );
            const replayed = await replay(tx, key);
            if (replayed) return { ticket: replayed, notice: null };
          }
          const [selected] = await tx
            .select()
            .from(category)
            .where(and(eq(category.id, input.categoryId), eq(category.enabled, true)));
          if (!selected) throw httpErrors.badRequest('Category is not available');
          if (account.anonymous) {
            const [existingTicket] = await tx
              .select({ id: ticket.id })
              .from(ticket)
              .where(eq(ticket.consumerId, account.id))
              .limit(1);
            if (existingTicket) {
              throw httpErrors.conflict('Anonymous consumers may submit only one ticket');
            }
          }
          const id = randomUUID();
          const now = new Date();
          const trackingCode = generateTrackingCode();
          // Denunciations auto-route straight to the category's default compliance sector when enabled.
          let defaultSector: { id: string; name: string } | undefined;
          if (input.type === 'DENUNCIA' && selected.defaultSectorId) {
            const [foundSector] = await tx
              .select({ id: sector.id, name: sector.name })
              .from(sector)
              .where(and(eq(sector.id, selected.defaultSectorId), eq(sector.enabled, true)));
            defaultSector = foundSector;
          }
          await tx.insert(ticket).values({
            ...input,
            id,
            version: 0,
            companyId,
            consumerId: account.id,
            status: defaultSector ? 'ROUTED' : 'SUBMITTED',
            sectorId: defaultSector?.id ?? null,
            trackingCode,
            priority: selected.defaultPriority,
            submissionKey: key ?? null,
            submissionHash: key ? hash : null,
            createdAt: now,
            updatedAt: now,
            firstResponseDueAt: addCalendarDays(now, DEFAULT_FIRST_RESPONSE_DAYS),
          });
          if (account.anonymous) {
            // Bind the anonymous consumer's return credential to the ticket's single code.
            const accessKey = accessKeyForCode(trackingCode);
            await tx
              .update(consumer)
              .set({
                keySelector: accessKey.selector,
                keyVerifierHash: hashVerifier(accessKey.verifier),
                version: sql`${consumer.version} + 1`,
                updatedAt: now,
              })
              .where(eq(consumer.id, account.id));
          }
          await tx.insert(ticketEvent).values({
            id: randomUUID(),
            version: 0,
            companyId,
            ticketId: id,
            kind: 'SUBMITTED',
            actorKind: 'CONSUMER',
            actorId: account.id,
            occurredAt: now,
          });
          if (defaultSector) {
            await tx.insert(ticketEvent).values({
              id: randomUUID(),
              version: 0,
              companyId,
              ticketId: id,
              kind: 'ROUTED',
              actorKind: 'SYSTEM',
              actorId: null,
              note: defaultSector.name,
              // 1ms after SUBMITTED so the timeline order is deterministic regardless of UUID sort.
              occurredAt: new Date(now.getTime() + 1),
            });
          }
          const enqueued = await enqueueNotification(tx, companyId, now, {
            recipient: { kind: 'CONSUMER', id: account.id },
            ticketId: id,
            type: 'STATUS_CHANGED',
            content: 'Seu chamado foi recebido e aguarda atendimento.',
          });
          return { ticket: response(await readable(tx, id, account)), notice: enqueued };
        });
        result = created.ticket;
        notice = created.notice;
      } catch (error) {
        if (!key || !isUniqueViolation(error, 'ticket_submission_unique')) throw error;
        // The failed insert aborted that transaction, so the winner is read in a new one.
        const replayed = await withCompany(app.db, companyId, (tx) => replay(tx, key));
        if (!replayed) throw httpErrors.conflict('Submission key already used');
        result = replayed;
      }
      if (notice) await publishNotification(app, companyId, notice);
      return reply.code(201).send({
        ticket: result,
        trackingCode: result.trackingCode,
        trackingCodeNotice: account.anonymous
          ? 'Guarde este código em local seguro. Ele é a única forma de voltar para acompanhar e responder ao seu chamado e não pode ser recuperado.'
          : 'Guarde este código para consultar o protocolo. Você também acompanha o chamado entrando na sua conta.',
      });
    },
  );

  app.get(
    '/api/tickets',
    { schema: { querystring: TicketListQuery, response: { 200: TicketPage } } },
    async (request) => {
      const account = accountOf(request);
      const q = request.query;
      return withCompany(app.db, companyOf(request).id, async (tx) => {
        const where = and(
          readableTicketsCondition(account),
          q.status ? eq(ticket.status, q.status) : undefined,
          q.type ? eq(ticket.type, q.type) : undefined,
          q.categoryId ? eq(ticket.categoryId, q.categoryId) : undefined,
          q.sectorId ? eq(ticket.sectorId, q.sectorId) : undefined,
          q.assigneeId ? eq(ticket.assigneeId, q.assigneeId) : undefined,
          q.q ? ilike(ticket.problem, `%${escapeLike(q.q)}%`) : undefined,
          q.from ? gte(ticket.createdAt, new Date(q.from)) : undefined,
          q.to ? lte(ticket.createdAt, new Date(q.to)) : undefined,
        );
        const column = q.sort.includes('updatedAt') ? ticket.updatedAt : ticket.createdAt;
        const [total] = await tx.select({ value: count() }).from(ticket).where(where);
        const rows = await queryTickets(tx)
          .where(where)
          .orderBy(q.sort.startsWith('-') ? desc(column) : asc(column), asc(ticket.id))
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize);
        const matching = total?.value ?? 0;
        return {
          data: rows.map(response),
          pagination: {
            page: q.page,
            pageSize: q.pageSize,
            total: matching,
            totalPages: Math.ceil(matching / q.pageSize),
          },
        };
      });
    },
  );
  app.get(
    '/api/tickets/by-code/:trackingCode',
    {
      preHandler: rateLimit(app, { name: 'ticket-lookup', max: 30, windowSeconds: 60 }),
      // Accept any non-slash string here so whitespace-only or oversized params still hit the
      // rate limit and receive the uniform 404 below instead of disclosing 400 validation errors.
      schema: { params: z.object({ trackingCode: z.string() }), response: { 200: TicketResponse } },
    },
    async (request) => {
      const account = accountOf(request);
      const code = normalizeTrackingCode(request.params.trackingCode);
      if (!code) throw httpErrors.notFound('Ticket not found');
      return withCompany(app.db, companyOf(request).id, async (tx) => {
        const [row] = await queryTickets(tx).where(eq(ticket.trackingCode, code));
        if (!row || !canReadTicket(account, row.ticket))
          throw httpErrors.notFound('Ticket not found');
        return response(row);
      });
    },
  );
  app.get(
    '/api/tickets/:id',
    { schema: { params: IdParam, response: { 200: TicketResponse } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) =>
        response(await readable(tx, request.params.id, accountOf(request))),
      ),
  );
  app.get(
    '/api/tickets/:id/events',
    { schema: { params: IdParam, response: { 200: TicketEventList } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, async (tx) => {
        const account = accountOf(request);
        await readable(tx, request.params.id, account);
        // Names come from the actor's own table; an anonymous consumer has none to show.
        const events = await tx
          .select({ event: ticketEvent, employeeName: employee.name, consumerName: consumer.name })
          .from(ticketEvent)
          .leftJoin(
            employee,
            and(eq(ticketEvent.actorKind, 'EMPLOYEE'), eq(employee.id, ticketEvent.actorId)),
          )
          .leftJoin(
            consumer,
            and(eq(ticketEvent.actorKind, 'CONSUMER'), eq(consumer.id, ticketEvent.actorId)),
          )
          .where(eq(ticketEvent.ticketId, request.params.id))
          .orderBy(asc(ticketEvent.occurredAt), asc(ticketEvent.id));
        const forConsumer = account.kind === 'CONSUMER';
        return events.map(({ event, employeeName, consumerName }) => {
          const notePublic = noteVisibleToConsumer(event);
          return {
            id: event.id,
            ticketId: event.ticketId,
            kind: event.kind,
            actor: {
              kind: event.actorKind,
              id: event.actorId,
              name: event.actorKind === 'EMPLOYEE' ? employeeName : consumerName,
            },
            note: forConsumer && !notePublic ? null : event.note,
            notePublic,
            occurredAt: event.occurredAt.toISOString(),
          };
        });
      }),
  );
};
