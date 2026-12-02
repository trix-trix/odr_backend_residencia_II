import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  AssignTicketRequest,
  ChooseResolutionPathRequest,
  CloseTicketRequest,
  IdParam,
  PrioritizeTicketRequest,
  ReopenTicketRequest,
  ResolveTicketRequest,
  RouteTicketRequest,
  TicketResponse,
  type TicketEventKind,
  type TicketStatus,
} from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Executor, withCompany } from '../../db';
import {
  type Ticket,
  employee,
  role,
  satisfactionSurvey,
  sector,
  ticket,
  ticketEvent,
} from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { type Account, can } from '../auth/account';
import { activeMediation, openMediation } from '../mediation/mediations';
import { fromMask } from '../permissions/permissions';
import {
  type EnqueuedNotification,
  type NotifyInput,
  enqueueNotification,
} from '../notifications/outbox';
import { publishNotification } from '../realtime/publish';
import { queryTickets, readable, response } from './routes';
import { DEFAULT_CONSUMER_REPLY_DAYS, addCalendarDays } from './sla';
import { type TicketAction, assertTransitionAllowed, nextStatusFor } from './state-machine';

/**
 * The chamado state machine. Every transition is one of these actions; anything else is 409.
 *
 *   SUBMITTED      → ROUTED (route), IN_SERVICE (assign)
 *   ROUTED         → ROUTED (route to another sector), IN_SERVICE (assign)
 *   IN_SERVICE     → IN_SERVICE (route keeps it, assign reassigns), IN_NEGOTIATION (resolution-path
 *                    NEGOTIATION), IN_MEDIATION (resolution-path MEDIATION, or forwarding to
 *                    mediation), RESOLVED (resolve)
 *   IN_NEGOTIATION → IN_SERVICE (resolution-path OTHER), IN_MEDIATION (as above), RESOLVED (resolve)
 *   IN_MEDIATION   → IN_SERVICE (the mediation is refused, or ends without agreement),
 *                    RESOLVED (resolve, once no mediation is open)
 *   RESOLVED       → CLOSED (close)
 *   CLOSED         → nothing
 *
 * Mediation moves live in modules/mediation; route, assign and resolve are here.
 */
export const OPEN: readonly TicketStatus[] = ['SUBMITTED', 'ROUTED', 'IN_SERVICE'];
export const IN_WORK: readonly TicketStatus[] = ['IN_SERVICE', 'IN_NEGOTIATION', 'IN_MEDIATION'];

/** What the consumer is told when their chamado changes status. No details: they open the ticket. */
export const STATUS_NOTICE: Partial<Record<TicketStatus, string>> = {
  ROUTED: 'Seu chamado foi encaminhado ao setor responsável.',
  IN_SERVICE: 'Seu chamado está em atendimento.',
  IN_NEGOTIATION: 'Seu chamado entrou em negociação.',
  IN_MEDIATION: 'Seu chamado foi encaminhado para mediação.',
  RESOLVED: 'Seu chamado foi resolvido. Confira a resposta da empresa.',
  CLOSED: 'Seu chamado foi encerrado.',
};

interface Change {
  set: Partial<Pick<Ticket, 'status' | 'sectorId' | 'assigneeId' | 'priority'>> &
    Partial<
      Pick<
        Ticket,
        | 'resolution'
        | 'resolutionPath'
        | 'resolvedAt'
        | 'closedAt'
        | 'firstRespondedAt'
        | 'consumerReplyDueAt'
      >
    >;
  event: TicketEventKind;
  note?: string | null;
  /** Staff chose to show the note to the consumer; internal otherwise. */
  notePublic?: boolean;
  /** Extra notifications beyond the consumer's status notice (e.g. telling a new assignee). */
  notify?: NotifyInput[];
}

export function requireStatus(current: Ticket, allowed: readonly TicketStatus[]) {
  if (!allowed.includes(current.status)) {
    throw httpErrors.conflict('Ticket is not in a state that allows this action');
  }
}

/** Resolving and closing belong to whoever works the case, or to someone who routes work. */
export function requireOwnerOrSupervisor(account: Account, current: Ticket) {
  if (current.assigneeId !== account.id && !can(account, 'TICKET_ASSIGN')) {
    throw httpErrors.forbidden('Only the assigned employee may do this');
  }
}

/**
 * Reads the chamado through `canReadTicket` (404 otherwise), lets `plan` decide the change, then
 * writes it version-matched (409 if it changed since the read), appends the event and, on a status
 * change, notifies the consumer, all in one transaction.
 */
async function act(
  app: FastifyInstance,
  request: FastifyRequest<{ Params: IdParam }>,
  plan: (tx: Executor, current: Ticket, account: Account, now: Date) => Promise<Change>,
): Promise<TicketResponse> {
  const account = accountOf(request);
  const companyId = companyOf(request).id;
  const result = await withCompany(app.db, companyId, async (tx) => {
    const notices: EnqueuedNotification[] = [];
    const current = (await readable(tx, request.params.id, account)).ticket;
    if (current.status === 'CLOSED') throw httpErrors.conflict('Ticket is closed');
    const now = new Date();
    const change = await plan(tx, current, account, now);
    const updated = await tx
      .update(ticket)
      .set({ ...change.set, version: current.version + 1, updatedAt: now })
      .where(and(eq(ticket.id, current.id), eq(ticket.version, current.version)))
      .returning({ id: ticket.id });
    if (updated.length === 0) throw httpErrors.conflict('Ticket changed; reload and try again');
    await tx.insert(ticketEvent).values({
      id: randomUUID(),
      version: 0,
      companyId,
      ticketId: current.id,
      kind: change.event,
      actorKind: account.kind,
      actorId: account.id,
      note: change.note ?? null,
      notePublic: change.notePublic ?? false,
      occurredAt: now,
    });
    const status = change.set.status;
    const notice =
      account.kind !== 'CONSUMER' && status && status !== current.status
        ? STATUS_NOTICE[status]
        : undefined;
    if (notice) {
      notices.push(
        await enqueueNotification(tx, companyId, now, {
          recipient: { kind: 'CONSUMER', id: current.consumerId },
          ticketId: current.id,
          type: 'STATUS_CHANGED',
          content: notice,
        }),
      );
    }
    for (const extra of change.notify ?? []) {
      notices.push(await enqueueNotification(tx, companyId, now, extra));
    }
    // Read without the access check: routing can move a chamado out of the actor's own reach.
    const [row] = await queryTickets(tx).where(eq(ticket.id, current.id));
    if (!row) throw httpErrors.notFound('Ticket not found');
    return { ticket: response(row), notices };
  });
  await Promise.all(result.notices.map((notice) => publishNotification(app, companyId, notice)));
  return result.ticket;
}

const schemaFor = <Body>(body: Body) => ({
  params: IdParam,
  body,
  response: { 200: TicketResponse },
});

export const ticketActionRoutes: FastifyPluginAsyncZod = async (app) => {
  app.post(
    '/api/tickets/:id/route',
    {
      config: { access: { permission: 'TICKET_ASSIGN' } },
      schema: schemaFor(RouteTicketRequest),
    },
    async (request) =>
      act(app, request, async (tx, current) => {
        const status = nextStatusFor(current.status, 'ROUTE');
        const [target] = await tx
          .select()
          .from(sector)
          .where(and(eq(sector.id, request.body.sectorId), eq(sector.enabled, true)));
        if (!target) throw httpErrors.badRequest('Sector is not available');
        if (target.id === current.sectorId) throw httpErrors.conflict('Already in this sector');
        return {
          set: {
            sectorId: target.id,
            status,
          },
          event: 'ROUTED',
          note: target.name,
        };
      }),
  );

  app.post('/api/tickets/:id/assign', { schema: schemaFor(AssignTicketRequest) }, async (request) =>
    act(app, request, async (tx, current, account) => {
      const { assigneeId } = request.body;
      // Taking a case needs TICKET_RESPOND; handing it to someone else needs TICKET_ASSIGN.
      const allowed =
        assigneeId === account.id
          ? can(account, 'TICKET_RESPOND') || can(account, 'TICKET_ASSIGN')
          : can(account, 'TICKET_ASSIGN');
      if (account.kind !== 'EMPLOYEE' || !allowed) throw httpErrors.forbidden('Access denied');
      const status = nextStatusFor(current.status, 'ASSIGN');
      if (current.assigneeId === assigneeId) throw httpErrors.conflict('Already assigned');
      const [assigneeRow] = await tx
        .select({ employee, permissionMask: role.permissionMask })
        .from(employee)
        .innerJoin(role, eq(role.id, employee.roleId))
        .where(and(eq(employee.id, assigneeId), eq(employee.enabled, true)));
      if (!assigneeRow) throw httpErrors.badRequest('Employee is not available');
      const assignee = assigneeRow.employee;
      if (
        current.type === 'DENUNCIA' &&
        !fromMask(assigneeRow.permissionMask).includes('DENUNCIATION_VIEW')
      ) {
        throw httpErrors.badRequest('Employee is not authorized for denunciations');
      }
      // Scope bounds the object: below INSTALLATION, work goes only to the actor's own sector.
      if (
        account.scope !== 'INSTALLATION' &&
        assigneeId !== account.id &&
        assignee.sectorId !== account.sectorId
      ) {
        throw httpErrors.badRequest('Employee is not available');
      }
      // A hand-off tells the new assignee; taking one's own case notifies no one but the consumer.
      const handoff = assigneeId !== account.id;
      return {
        set: {
          assigneeId,
          sectorId: current.sectorId ?? assignee.sectorId,
          status,
        },
        event: 'ASSIGNED',
        // The actor line already names whoever took the case; a note only for a hand-off.
        note: handoff ? assignee.name : null,
        notify: handoff
          ? [
              {
                recipient: { kind: 'EMPLOYEE', id: assigneeId },
                ticketId: current.id,
                type: 'STATUS_CHANGED',
                content: 'Um chamado foi atribuído a você.',
                subject: 'Chamado atribuído a você',
              },
            ]
          : undefined,
      };
    }),
  );

  app.post(
    '/api/tickets/:id/priority',
    {
      config: { access: { permission: 'TICKET_PRIORITIZE' } },
      schema: schemaFor(PrioritizeTicketRequest),
    },
    async (request) =>
      act(app, request, async (_tx, current) => {
        assertTransitionAllowed(current.status, 'PRIORITIZE');
        if (current.priority === request.body.priority) {
          throw httpErrors.conflict('Priority unchanged');
        }
        return { set: { priority: request.body.priority }, event: 'PRIORITISED' };
      }),
  );

  app.post(
    '/api/tickets/:id/resolution-path',
    {
      config: { access: { permission: 'TICKET_RESPOND' } },
      schema: schemaFor(ChooseResolutionPathRequest),
    },
    async (request) =>
      act(app, request, async (tx, current, account, now) => {
        const { path } = request.body;
        const action: TicketAction =
          path === 'NEGOTIATION'
            ? 'START_NEGOTIATION'
            : path === 'MEDIATION'
              ? 'START_MEDIATION'
              : 'CHOOSE_OTHER_PATH';
        const status = nextStatusFor(current.status, action);
        requireOwnerOrSupervisor(account, current);
        if (status === current.status && current.resolutionPath === path) {
          throw httpErrors.conflict('This resolution path is already chosen');
        }
        // A chamado in mediation always has the mediation it is in.
        if (path === 'MEDIATION') await openMediation(tx, current.companyId, current.id, now);
        return {
          set: { resolutionPath: path, status },
          event: 'RESOLUTION_PATH_CHOSEN',
          note: request.body.note ?? null,
          notePublic: request.body.notePublic ?? false,
        };
      }),
  );

  app.post(
    '/api/tickets/:id/resolve',
    {
      config: { access: { permission: 'TICKET_RESPOND' } },
      schema: schemaFor(ResolveTicketRequest),
    },
    async (request) =>
      act(app, request, async (tx, current, account, now) => {
        const status = nextStatusFor(current.status, 'RESOLVE');
        requireOwnerOrSupervisor(account, current);
        // A mediation still under way must end (closed or refused) before the chamado is resolved.
        if (await activeMediation(tx, current.id)) {
          throw httpErrors.conflict('Ticket has an open mediation');
        }
        // Open the satisfaction survey for the consumer. It does not gate closure (see TODO.md);
        // onConflictDoNothing keeps it idempotent if a chamado is resolved more than once.
        await tx
          .insert(satisfactionSurvey)
          .values({
            id: randomUUID(),
            version: 0,
            companyId: current.companyId,
            ticketId: current.id,
            consumerId: current.consumerId,
            status: 'PENDING',
            createdAt: now,
          })
          .onConflictDoNothing({
            target: [satisfactionSurvey.companyId, satisfactionSurvey.ticketId],
          });
        return {
          set: {
            status,
            resolution: request.body.resolution,
            resolutionPath: request.body.resolutionPath,
            resolvedAt: now,
            firstRespondedAt: current.firstRespondedAt ?? now,
            consumerReplyDueAt: addCalendarDays(now, DEFAULT_CONSUMER_REPLY_DAYS),
          },
          event: 'RESOLVED',
          note: request.body.resolution,
        };
      }),
  );

  app.post('/api/tickets/:id/reopen', { schema: schemaFor(ReopenTicketRequest) }, async (request) =>
    act(app, request, async (_tx, current, account) => {
      const allowed =
        account.kind === 'CONSUMER'
          ? current.consumerId === account.id && can(account, 'TICKET_REPLY')
          : can(account, 'TICKET_ASSIGN');
      if (!allowed) {
        throw httpErrors.forbidden('Only the consumer or a supervisor may reopen this ticket');
      }
      const status = nextStatusFor(current.status, 'REOPEN');
      return {
        set: {
          status,
          resolvedAt: null,
          consumerReplyDueAt: null,
        },
        event: 'STATUS_CHANGED',
        note: request.body.reason,
        notePublic: request.body.notePublic ?? false,
        notify:
          account.kind === 'CONSUMER' && current.assigneeId
            ? [
                {
                  recipient: { kind: 'EMPLOYEE', id: current.assigneeId },
                  ticketId: current.id,
                  type: 'STATUS_CHANGED',
                  content: 'O consumidor reabriu um chamado atribuído a você.',
                  subject: 'Chamado reaberto',
                },
              ]
            : undefined,
      };
    }),
  );

  app.post(
    '/api/tickets/:id/close',
    {
      config: { access: { permission: 'TICKET_CLOSE' } },
      schema: schemaFor(CloseTicketRequest),
    },
    async (request) =>
      act(app, request, async (_tx, current, account, now) => {
        const status = nextStatusFor(current.status, 'CLOSE');
        requireOwnerOrSupervisor(account, current);
        return {
          set: { status, closedAt: now },
          event: 'CLOSED',
          note: request.body.note || null,
          notePublic: request.body.notePublic ?? false,
        };
      }),
  );
};
