import { createHash, randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  AcceptAgreementRequest,
  AcceptAgreementResponse,
  type ActorKind,
  type AgreementParty,
  AgreementResponse,
  type AgreementSignatureEvidence,
  CloseMediationRequest,
  CreateAgreementRequest,
  ExternalEnvelopeResponse,
  ExternalSignatureWebhookRequest,
  ForwardToMediationRequest,
  IdParam,
  MediationList,
  MediationListQuery,
  MediationPage,
  MediationResponse,
  NoAgreementRequest,
  NoAgreementResponse,
  RefuseMediationRequest,
  SignatureProvider,
  SignatureProviderStatusResponse,
  type TicketEventKind,
} from '@residencia/contracts';
import { and, asc, count, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { type Executor, isUniqueViolation } from '../../db';
import {
  type Agreement,
  type AgreementAcceptance,
  type Mediation,
  type Ticket,
  agreement,
  agreementAcceptance,
  conversation,
  mediation,
  ticket,
  ticketEvent,
} from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { rateLimit } from '../../plugins/rate-limit';
import {
  type SignatureProviderClient,
  computeSignatureHash,
  hashDocument,
  maskDocument,
} from '../../signatures';
import { type Account, can } from '../auth/account';
import { type NotifyInput, enqueueNotification } from '../notifications/outbox';
import { withPublishedNotifications } from '../realtime/publish';
import { canReadTicket, readableTicketsCondition } from '../tickets/access';
import {
  IN_WORK,
  STATUS_NOTICE,
  requireOwnerOrSupervisor,
  requireStatus,
} from '../tickets/actions';
import { DEFAULT_CONSUMER_REPLY_DAYS, addCalendarDays } from '../tickets/sla';
import { readable } from '../tickets/routes';
import { openSatisfactionSurvey } from '../surveys/open';
import { buildAgreementPdf } from './agreement-pdf';
import { expireMediation, scheduleMediationDeadlines } from './deadlines';
import { readMediationSettings } from './settings';
import {
  activeMediation,
  expireAgreements,
  mediationResponse,
  openMediation,
  releaseWaitingMediations,
  updateMediation,
} from './mediations';

// Mediation is a phase of the chamado, so everything here is read through `canReadTicket` (404
// otherwise) and every step lands in the chamado's andamento. Each step that appends to it also
// writes the chamado version-matched, so two staff steps on one chamado cannot interleave.

type TicketChange = Partial<
  Pick<
    Ticket,
    | 'status'
    | 'assigneeId'
    | 'resolutionPath'
    | 'resolution'
    | 'resolvedAt'
    | 'firstRespondedAt'
    | 'consumerReplyDueAt'
  >
>;

interface Step {
  companyId: string;
  account: Account;
  now: Date;
}

/** Writes the chamado if it is still the version that was read, then appends `event`. */
async function recordStep(
  tx: Executor,
  current: Ticket,
  step: Step,
  event: TicketEventKind,
  note: string | null,
  set: TicketChange = {},
  notePublic = false,
): Promise<void> {
  const updated = await tx
    .update(ticket)
    .set({ ...set, version: current.version + 1, updatedAt: step.now })
    .where(and(eq(ticket.id, current.id), eq(ticket.version, current.version)))
    .returning({ id: ticket.id });
  if (updated.length === 0) throw httpErrors.conflict('Ticket changed; reload and try again');
  await tx.insert(ticketEvent).values({
    id: randomUUID(),
    version: 0,
    companyId: step.companyId,
    ticketId: current.id,
    kind: event,
    actorKind: step.account.kind,
    actorId: step.account.id,
    note,
    notePublic,
    occurredAt: step.now,
  });
}

const RESOLVED_BY_AGREEMENT =
  'O acordo do seu chamado está em vigor e o chamado foi resolvido. Conte como foi o atendimento na pesquisa de satisfação.';

/**
 * An agreement in effect resolves the chamado: its terms become the resolution, any mediation
 * still open ends with its conversation, and the survey opens. Staff may still reopen it. Returns
 * the change for the caller's version-matched write, empty when the chamado is not in work (it was
 * resolved meanwhile, say), and whether it resolves.
 */
async function settleEffectiveAgreement(
  tx: Executor,
  current: Ticket,
  effective: Agreement,
  now: Date,
): Promise<{ set: TicketChange; resolved: boolean }> {
  if (!IN_WORK.includes(current.status)) return { set: {}, resolved: false };
  const running = await activeMediation(tx, current.id);
  if (running) await updateMediation(tx, running, { status: 'CLOSED', closedAt: now }, now);
  await closeMediationConversation(tx, current.id, now);
  await openSatisfactionSurvey(tx, current, now);
  return {
    resolved: true,
    set: {
      status: 'RESOLVED',
      resolution: effective.terms.slice(0, 5000),
      resolutionPath:
        effective.mediationId !== null || current.status === 'IN_MEDIATION'
          ? 'MEDIATION'
          : (current.resolutionPath ?? 'NEGOTIATION'),
      resolvedAt: now,
      firstRespondedAt: current.firstRespondedAt ?? now,
      consumerReplyDueAt: addCalendarDays(now, DEFAULT_CONSUMER_REPLY_DAYS),
    },
  };
}

/**
 * The RESOLVED entry that follows RESULT_FORMALISED. A millisecond later, so the andamento, which
 * orders by time, always reads formalised before resolved.
 */
async function recordAgreementResolution(
  tx: Executor,
  companyId: string,
  current: Ticket,
  effective: Agreement,
  actor: { kind: ActorKind; id: string | null },
  now: Date,
) {
  await tx.insert(ticketEvent).values({
    id: randomUUID(),
    version: 0,
    companyId,
    ticketId: current.id,
    kind: 'RESOLVED',
    actorKind: actor.kind,
    actorId: actor.id,
    note: `Resolvido pelo acordo em vigor: ${effective.terms}`.slice(0, 500),
    occurredAt: new Date(now.getTime() + 1),
  });
}

function notifyConsumer(
  tx: Executor,
  current: Ticket,
  step: Step,
  content: string,
  type: NotifyInput['type'] = 'STATUS_CHANGED',
) {
  return enqueueNotification(tx, step.companyId, step.now, {
    recipient: { kind: 'CONSUMER', id: current.consumerId },
    ticketId: current.id,
    type,
    content,
  });
}

async function readableMediation(tx: Executor, account: Account, id: string) {
  const [found] = await tx
    .select({ mediation, ticket })
    .from(mediation)
    .innerJoin(ticket, eq(ticket.id, mediation.ticketId))
    .where(eq(mediation.id, id));
  if (!found || !canReadTicket(account, found.ticket)) {
    throw httpErrors.notFound('Mediation not found');
  }
  return found;
}

/** Whoever works the case, its mediator, or someone who routes work may formalise its outcome. */
function requireCaseworker(account: Account, current: Ticket, active: Mediation | undefined) {
  if (
    current.assigneeId !== account.id &&
    active?.mediatorId !== account.id &&
    !can(account, 'TICKET_ASSIGN')
  ) {
    throw httpErrors.forbidden('Only the assigned employee or the mediator may do this');
  }
}

/** Closes the chamado's mediation conversation, if one is open. */
async function closeMediationConversation(tx: Executor, ticketId: string, now: Date) {
  await tx
    .update(conversation)
    .set({ closedAt: now })
    .where(
      and(
        eq(conversation.ticketId, ticketId),
        eq(conversation.type, 'MEDIATION'),
        isNull(conversation.closedAt),
      ),
    );
}

/** The chamado's MEDIATION conversation, opened or reopened for a mediation being taken. */
async function openMediationConversation(
  tx: Executor,
  companyId: string,
  ticketId: string,
  now: Date,
) {
  // The unique (ticket, type) makes a concurrent accept wait here, then lose on the version check.
  const [inserted] = await tx
    .insert(conversation)
    .values({
      id: randomUUID(),
      version: 0,
      companyId,
      ticketId,
      type: 'MEDIATION',
      openedAt: now,
      closedAt: null,
    })
    .onConflictDoNothing({ target: [conversation.ticketId, conversation.type] })
    .returning();
  if (inserted) return inserted;
  const [existing] = await tx
    .select()
    .from(conversation)
    .where(and(eq(conversation.ticketId, ticketId), eq(conversation.type, 'MEDIATION')));
  if (!existing) throw new Error('Mediation conversation vanished');
  if (existing.closedAt === null) return existing;
  // A previous mediation closed it; a new one carries on in the same thread.
  const [reopened] = await tx
    .update(conversation)
    .set({ closedAt: null, version: existing.version + 1 })
    .where(and(eq(conversation.id, existing.id), eq(conversation.version, existing.version)))
    .returning();
  if (!reopened) throw httpErrors.conflict('Conversation changed; reload and try again');
  return reopened;
}

const termsHashOf = (terms: string) => createHash('sha256').update(terms, 'utf8').digest('hex');

function signatureEvidenceOf(a: AgreementAcceptance): AgreementSignatureEvidence | null {
  if (a.accepted !== true || !a.signatureHash || !a.signerName || !a.acceptedAt) {
    return null;
  }
  return {
    signerName: a.signerName,
    signerIdentifier: a.signerIdentifier ?? null,
    ipAddress: a.signerIp ?? null,
    userAgent: a.signerUserAgent ?? null,
    signatureHash: a.signatureHash,
    provider: a.signatureProvider ?? 'INTERNAL',
    externalSignatureId: a.externalSignatureId ?? null,
    signedAt: a.acceptedAt.toISOString(),
  };
}

function agreementResponse(row: Agreement, acceptances: AgreementAcceptance[]): AgreementResponse {
  // The company states its position first, so it is listed first.
  const order: AgreementParty[] = ['COMPANY', 'COLLABORATOR', 'CONSUMER'];
  return {
    id: row.id,
    ticketId: row.ticketId,
    mediationId: row.mediationId,
    terms: row.terms,
    termsHash: row.termsHash,
    status: row.status,
    acceptanceDeadlineAt: row.acceptanceDeadlineAt.toISOString(),
    acceptances: acceptances
      .filter((a) => a.agreementId === row.id)
      .sort((a, b) => order.indexOf(a.party) - order.indexOf(b.party))
      .map((a) => ({
        party: a.party,
        accepted: a.accepted,
        acceptedAt: a.acceptedAt?.toISOString() ?? null,
        signature: signatureEvidenceOf(a),
      })),
    createdAt: row.createdAt.toISOString(),
    effectiveAt: row.effectiveAt?.toISOString() ?? null,
    signatureProvider: row.signatureProvider,
    externalEnvelopeId: row.externalEnvelopeId ?? null,
    externalSigningUrl: row.externalSigningUrl ?? null,
    externalStatus: row.externalStatus,
  };
}

const AgreementList = z.array(AgreementResponse);
const ProviderParam = z.object({ provider: SignatureProvider });

export const mediationRoutes: FastifyPluginAsyncZod<{
  signatures: SignatureProviderClient;
}> = async (app, { signatures }) => {
  scheduleMediationDeadlines(app, app.config.mediationDeadlineSweepSeconds);
  const webhookLimit = rateLimit(app, { name: 'signature-webhook', max: 60, windowSeconds: 60, keyBy: 'ip' });

  app.get(
    '/api/signatures/status',
    { schema: { response: { 200: SignatureProviderStatusResponse } } },
    () => ({
      provider: signatures.provider,
      externalEnabled: signatures.externalEnabled,
    }),
  );
  app.get(
    '/api/mediations',
    {
      config: { access: { permission: 'MEDIATION_CONDUCT' } },
      schema: { querystring: MediationListQuery, response: { 200: MediationPage } },
    },
    async (request) => {
      const account = accountOf(request);
      const q = request.query;
      return withPublishedNotifications(app, companyOf(request).id, async (tx) => {
        const where = and(
          readableTicketsCondition(account),
          q.status ? eq(mediation.status, q.status) : undefined,
        );
        const [total] = await tx
          .select({ value: count() })
          .from(mediation)
          .innerJoin(ticket, eq(ticket.id, mediation.ticketId))
          .where(where);
        const rows = await tx
          .select({ mediation })
          .from(mediation)
          .innerJoin(ticket, eq(ticket.id, mediation.ticketId))
          .where(where)
          .orderBy(desc(mediation.createdAt), asc(mediation.id))
          .limit(q.pageSize)
          .offset((q.page - 1) * q.pageSize);
        const matching = total?.value ?? 0;
        return {
          data: rows.map((row) => mediationResponse(row.mediation)),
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
    '/api/tickets/:id/mediations',
    { schema: { params: IdParam, response: { 200: MediationList } } },
    async (request) =>
      withPublishedNotifications(app, companyOf(request).id, async (tx) => {
        await readable(tx, request.params.id, accountOf(request));
        const rows = await tx
          .select()
          .from(mediation)
          .where(eq(mediation.ticketId, request.params.id))
          .orderBy(desc(mediation.createdAt), asc(mediation.id));
        return rows.map(mediationResponse);
      }),
  );

  app.post(
    '/api/tickets/:id/mediations',
    {
      config: { access: { permission: 'TICKET_RESPOND' } },
      schema: {
        params: IdParam,
        body: ForwardToMediationRequest,
        response: { 201: MediationResponse },
      },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      const created = await withPublishedNotifications(app, companyId, async (tx) => {
        const current = (await readable(tx, request.params.id, account)).ticket;
        requireStatus(current, IN_WORK);
        requireOwnerOrSupervisor(account, current);
        const step = { companyId, account, now: new Date() };
        const row = await openMediation(tx, companyId, current.id, step.now);
        await recordStep(
          tx,
          current,
          step,
          'RESOLUTION_PATH_CHOSEN',
          request.body.note ?? null,
          { status: 'IN_MEDIATION', resolutionPath: 'MEDIATION' },
          request.body.notePublic ?? false,
        );
        if (current.status !== 'IN_MEDIATION' && STATUS_NOTICE.IN_MEDIATION) {
          await notifyConsumer(tx, current, step, STATUS_NOTICE.IN_MEDIATION);
        }
        return row;
      });
      return reply.code(201).send(mediationResponse(created));
    },
  );

  app.post(
    '/api/mediations/:id/accept',
    {
      config: { access: { permission: 'MEDIATION_CONDUCT' } },
      schema: { params: IdParam, response: { 200: MediationResponse } },
    },
    async (request) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      const outcome = await withPublishedNotifications(app, companyId, async (tx) => {
        const found = await readableMediation(tx, account, request.params.id);
        if (found.mediation.status !== 'FORWARDED') {
          throw httpErrors.conflict('Mediation is not awaiting a mediator');
        }
        if (found.ticket.status === 'CLOSED') throw httpErrors.conflict('Ticket is closed');
        const step = { companyId, account, now: new Date() };
        const deadline = found.mediation.responseDeadlineAt;
        if (deadline && step.now > deadline) {
          // Committed before the 409 goes out, so the sweep need not find it again.
          await expireMediation(tx, found.mediation, step.now);
          return null;
        }
        const thread = await openMediationConversation(tx, companyId, found.ticket.id, step.now);
        const updated = await updateMediation(
          tx,
          found.mediation,
          {
            status: 'IN_PROGRESS',
            mediatorId: account.id,
            startedAt: step.now,
            conversationId: thread.id,
          },
          step.now,
        );
        // One cargo: the staff member who mediates a chamado also works it if nobody did.
        await recordStep(tx, found.ticket, step, 'MEDIATION_ACCEPTED', null, {
          assigneeId: found.ticket.assigneeId ?? account.id,
        });
        await notifyConsumer(
          tx,
          found.ticket,
          step,
          'Um mediador aceitou a mediação do seu chamado.',
          'MEDIATION_STARTED',
        );
        return mediationResponse(updated);
      });
      if (!outcome) throw httpErrors.conflict('Mediation response deadline has expired');
      return outcome;
    },
  );

  app.post(
    '/api/mediations/:id/refuse',
    {
      config: { access: { permission: 'MEDIATION_CONDUCT' } },
      schema: {
        params: IdParam,
        body: RefuseMediationRequest,
        response: { 200: MediationResponse },
      },
    },
    async (request) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      return withPublishedNotifications(app, companyId, async (tx) => {
        const found = await readableMediation(tx, account, request.params.id);
        if (found.mediation.status !== 'FORWARDED') {
          throw httpErrors.conflict('Mediation is not awaiting a mediator');
        }
        if (found.ticket.status === 'CLOSED') throw httpErrors.conflict('Ticket is closed');
        const step = { companyId, account, now: new Date() };
        const { justification } = request.body;
        const updated = await updateMediation(
          tx,
          found.mediation,
          {
            status: 'REFUSED',
            mediatorId: account.id,
            refusalJustification: justification,
            closedAt: step.now,
          },
          step.now,
        );
        await recordStep(tx, found.ticket, step, 'MEDIATION_REFUSED', justification.slice(0, 500), {
          status: 'IN_SERVICE',
        });
        await notifyConsumer(
          tx,
          found.ticket,
          step,
          'A mediação do seu chamado foi recusada. O atendimento continua.',
        );
        return mediationResponse(updated);
      });
    },
  );

  app.post(
    '/api/mediations/:id/close',
    {
      config: { access: { permission: 'MEDIATION_CONDUCT' } },
      schema: {
        params: IdParam,
        body: CloseMediationRequest,
        response: { 200: MediationResponse },
      },
    },
    async (request) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      return withPublishedNotifications(app, companyId, async (tx) => {
        const found = await readableMediation(tx, account, request.params.id);
        requireCaseworker(account, found.ticket, found.mediation);
        if (
          found.mediation.status !== 'IN_PROGRESS' &&
          found.mediation.status !== 'AGREEMENT_PENDING'
        ) {
          throw httpErrors.conflict('Mediation is not under way');
        }
        const step = { companyId, account, now: new Date() };
        await expireAgreements(tx, found.ticket.id, step.now, { all: false });
        const [fresh] = await tx
          .select()
          .from(mediation)
          .where(eq(mediation.id, found.mediation.id));
        if (!fresh || (fresh.status !== 'IN_PROGRESS' && fresh.status !== 'AGREEMENT_PENDING')) {
          throw httpErrors.conflict('Mediation is not under way');
        }
        const [effective] = await tx
          .select({ id: agreement.id })
          .from(agreement)
          .where(
            and(
              eq(agreement.ticketId, found.ticket.id),
              eq(agreement.status, 'EFFECTIVE'),
              or(eq(agreement.mediationId, fresh.id), isNull(agreement.mediationId)),
            ),
          )
          .limit(1);
        if (request.body.outcome === 'AGREEMENT' && !effective) {
          throw httpErrors.conflict('An effective agreement is required to close with agreement');
        }
        if (request.body.outcome === 'NO_AGREEMENT' && effective) {
          throw httpErrors.conflict(
            'Cannot close without agreement after an agreement took effect',
          );
        }
        const updated = await updateMediation(
          tx,
          fresh,
          { status: 'CLOSED', closedAt: step.now },
          step.now,
        );
        await closeMediationConversation(tx, found.ticket.id, step.now);
        if (request.body.outcome === 'NO_AGREEMENT') {
          await expireAgreements(tx, found.ticket.id, step.now, { all: true });
          await recordStep(tx, found.ticket, step, 'NO_AGREEMENT_RECORDED', null, {
            status: 'IN_SERVICE',
          });
          await notifyConsumer(
            tx,
            found.ticket,
            step,
            'A mediação do seu chamado terminou sem acordo. O atendimento continua.',
          );
        } else {
          // An agreement taking effect resolves the chamado and closes its mediation, so this only
          // runs for one that took effect before that rule; staff then resolve it themselves.
          await recordStep(
            tx,
            found.ticket,
            step,
            'RESULT_FORMALISED',
            'Mediação encerrada com acordo.',
          );
          await notifyConsumer(
            tx,
            found.ticket,
            step,
            'A mediação do seu chamado terminou com acordo.',
          );
        }
        return mediationResponse(updated);
      });
    },
  );

  app.get(
    '/api/tickets/:id/agreements',
    { schema: { params: IdParam, response: { 200: AgreementList } } },
    async (request) =>
      withPublishedNotifications(app, companyOf(request).id, async (tx) => {
        const current = (await readable(tx, request.params.id, accountOf(request))).ticket;
        // Expiry is applied when read, so every reader sees the same status the accept route would.
        await expireAgreements(tx, current.id, new Date(), { all: false });
        const rows = await tx
          .select()
          .from(agreement)
          .where(eq(agreement.ticketId, current.id))
          .orderBy(desc(agreement.createdAt), asc(agreement.id));
        const acceptances =
          rows.length === 0
            ? []
            : await tx
                .select()
                .from(agreementAcceptance)
                .where(
                  inArray(
                    agreementAcceptance.agreementId,
                    rows.map((row) => row.id),
                  ),
                );
        return rows.map((row) => agreementResponse(row, acceptances));
      }),
  );

  app.post(
    '/api/tickets/:id/agreements',
    {
      config: { access: { permission: 'MEDIATION_FORMALIZE' } },
      schema: {
        params: IdParam,
        body: CreateAgreementRequest,
        response: { 201: AgreementResponse },
      },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      const body = request.body;
      const created = await withPublishedNotifications(app, companyId, async (tx) => {
        const current = (await readable(tx, request.params.id, account)).ticket;
        const running = await activeMediation(tx, current.id, ['IN_PROGRESS', 'AGREEMENT_PENDING']);
        requireCaseworker(account, current, running);
        requireStatus(current, IN_WORK);
        const step = { companyId, account, now: new Date() };
        const deadline = body.acceptanceDeadlineAt
          ? new Date(body.acceptanceDeadlineAt)
          : addCalendarDays(step.now, (await readMediationSettings(tx)).agreementAcceptanceDays);
        if (deadline <= step.now) {
          throw httpErrors.badRequest('Acceptance deadline must be in the future');
        }
        if (body.mediationId !== undefined) {
          const [named] = await tx
            .select()
            .from(mediation)
            .where(and(eq(mediation.id, body.mediationId), eq(mediation.ticketId, current.id)));
          if (!named) throw httpErrors.badRequest('Mediation is not part of this ticket');
          if (named.status !== 'IN_PROGRESS' && named.status !== 'AGREEMENT_PENDING') {
            throw httpErrors.conflict('Mediation is not under way');
          }
        }
        await expireAgreements(tx, current.id, step.now, { all: false });
        const [pending] = await tx
          .select({ id: agreement.id })
          .from(agreement)
          .where(and(eq(agreement.ticketId, current.id), eq(agreement.status, 'PENDING')))
          .limit(1);
        if (pending) throw httpErrors.conflict('An agreement is already awaiting acceptance');

        // Re-read after expiring overdue agreements: expiry may have bumped the mediation's
        // version and returned its status from AGREEMENT_PENDING to IN_PROGRESS.
        const linked =
          body.mediationId !== undefined
            ? (
                await tx
                  .select()
                  .from(mediation)
                  .where(
                    and(eq(mediation.id, body.mediationId), eq(mediation.ticketId, current.id)),
                  )
              )[0]
            : await activeMediation(tx, current.id, ['IN_PROGRESS', 'AGREEMENT_PENDING']);

        let row: Agreement | undefined;
        try {
          [row] = await tx
            .insert(agreement)
            .values({
              id: randomUUID(),
              version: 0,
              companyId,
              ticketId: current.id,
              mediationId: linked?.id ?? null,
              terms: body.terms,
              termsHash: termsHashOf(body.terms),
              status: 'PENDING',
              acceptanceDeadlineAt: deadline,
              createdAt: step.now,
              effectiveAt: null,
              signatureProvider: signatures.provider,
              externalEnvelopeId: null,
              externalSigningUrl: null,
              externalStatus: 'NONE',
            })
            .returning();
        } catch (error) {
          if (isUniqueViolation(error, 'agreement_one_pending_per_ticket')) {
            throw httpErrors.conflict('An agreement is already awaiting acceptance');
          }
          throw error;
        }
        if (!row) throw new Error('Agreement insert returned nothing');
        // Both COMPANY and CONSUMER must sign explicitly before the agreement takes effect.
        const acceptances = await tx
          .insert(agreementAcceptance)
          .values([
            {
              id: randomUUID(),
              version: 0,
              companyId,
              agreementId: row.id,
              party: 'COMPANY' as const,
              accepted: null,
              acceptedAt: null,
            },
            {
              id: randomUUID(),
              version: 0,
              companyId,
              agreementId: row.id,
              party: 'CONSUMER' as const,
              accepted: null,
              acceptedAt: null,
            },
          ])
          .returning();
        if (linked?.status === 'IN_PROGRESS') {
          await updateMediation(tx, linked, { status: 'AGREEMENT_PENDING' }, step.now);
        }
        await recordStep(tx, current, step, 'AGREEMENT_RECORDED', body.terms.slice(0, 500));
        await notifyConsumer(
          tx,
          current,
          step,
          'Um termo de acordo foi registrado no seu chamado.',
          'AGREEMENT_PENDING',
        );
        return agreementResponse(row, acceptances);
      });
      return reply.code(201).send(created);
    },
  );

  app.post(
    '/api/agreements/:id/accept',
    {
      schema: {
        params: IdParam,
        body: AcceptAgreementRequest,
        response: { 200: AcceptAgreementResponse },
      },
    },
    async (request) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      const body = request.body;
      const outcome = await withPublishedNotifications(app, companyId, async (tx) => {
        const [found] = await tx
          .select({ agreement, ticket })
          .from(agreement)
          .innerJoin(ticket, eq(ticket.id, agreement.ticketId))
          .where(eq(agreement.id, request.params.id));
        if (!found || !canReadTicket(account, found.ticket)) {
          throw httpErrors.notFound('Agreement not found');
        }
        const current = found.ticket;
        const [linked] = found.agreement.mediationId
          ? await tx.select().from(mediation).where(eq(mediation.id, found.agreement.mediationId))
          : [];
        let party: AgreementParty;
        if (account.kind === 'CONSUMER') {
          party = 'CONSUMER';
        } else {
          if (!can(account, 'MEDIATION_FORMALIZE')) throw httpErrors.forbidden('Access denied');
          requireCaseworker(account, current, linked);
          party = 'COMPANY';
        }
        if (current.status === 'CLOSED') throw httpErrors.conflict('Ticket is closed');
        if (found.agreement.status !== 'PENDING') {
          throw httpErrors.conflict('Agreement is no longer awaiting acceptance');
        }
        const now = new Date();
        if (now > found.agreement.acceptanceDeadlineAt) {
          // Committed before the 409 goes out, so the expiry is not lost with the refusal.
          await expireAgreements(tx, current.id, now, { all: false });
          return { expired: true as const };
        }
        if (body.termsHash.toLowerCase() !== found.agreement.termsHash) {
          throw httpErrors.conflict('Terms hash mismatch');
        }
        const acceptances = await tx
          .select()
          .from(agreementAcceptance)
          .where(eq(agreementAcceptance.agreementId, found.agreement.id));
        const mine = acceptances.find((a) => a.party === party);
        if (!mine || mine.accepted !== null) {
          throw httpErrors.conflict('Acceptance already recorded');
        }
        const signerName = body.accepted
          ? body.signerName?.trim() ||
            account.name?.trim() ||
            (party === 'CONSUMER' ? 'Consumidor' : 'Representante da empresa')
          : null;
        const signerIdentifier =
          body.accepted && body.signerDocument ? maskDocument(body.signerDocument) : null;
        const signerDocumentHash =
          body.accepted && body.signerDocument ? hashDocument(body.signerDocument) : null;
        const signerIp = body.accepted ? request.ip || null : null;
        const rawUserAgent = request.headers['user-agent'];
        const signerUserAgent =
          body.accepted && typeof rawUserAgent === 'string' && rawUserAgent.trim() !== ''
            ? rawUserAgent.trim().slice(0, 255)
            : null;
        const signatureProvider = body.accepted ? ('INTERNAL' as const) : null;
        const signatureHash =
          body.accepted && signerName
            ? computeSignatureHash({
                agreementId: found.agreement.id,
                termsHash: found.agreement.termsHash,
                party,
                signerName,
                signerDocumentHash,
                ipAddress: signerIp,
                signedAt: now.toISOString(),
                provider: 'INTERNAL',
              })
            : null;

        const [answered] = await tx
          .update(agreementAcceptance)
          .set({
            accepted: body.accepted,
            acceptedAt: now,
            signerName,
            signerIdentifier,
            signerDocumentHash,
            signerIp,
            signerUserAgent,
            signatureHash,
            signatureProvider,
            version: mine.version + 1,
          })
          .where(
            and(eq(agreementAcceptance.id, mine.id), eq(agreementAcceptance.version, mine.version)),
          )
          .returning();
        if (!answered) throw httpErrors.conflict('Acceptance already recorded');

        const after = acceptances.map((a) => (a.id === mine.id ? answered : a));
        const status: Agreement['status'] = !body.accepted
          ? 'EXPIRED'
          : after.every((a) => a.accepted === true)
            ? 'EFFECTIVE'
            : 'PENDING';
        const written = await tx
          .update(agreement)
          .set({
            status,
            effectiveAt: status === 'EFFECTIVE' ? now : null,
            version: found.agreement.version + 1,
          })
          .where(
            and(
              eq(agreement.id, found.agreement.id),
              eq(agreement.version, found.agreement.version),
            ),
          )
          .returning({ id: agreement.id });
        if (written.length === 0)
          throw httpErrors.conflict('Agreement changed; reload and try again');

        const staff = linked?.mediatorId ?? current.assigneeId;
        const recipient: NotifyInput['recipient'] | null =
          party === 'CONSUMER'
            ? staff
              ? { kind: 'EMPLOYEE', id: staff }
              : null
            : { kind: 'CONSUMER', id: current.consumerId };

        if (status === 'PENDING' && recipient) {
          await enqueueNotification(tx, companyId, now, {
            recipient,
            ticketId: current.id,
            type: 'AGREEMENT_PENDING',
            content:
              party === 'COMPANY'
                ? 'A empresa assinou o acordo e aguarda sua assinatura.'
                : 'O consumidor assinou o acordo e aguarda a assinatura da empresa.',
          });
        } else if (status !== 'PENDING') {
          const step = { companyId, account, now };
          if (status === 'EXPIRED')
            await releaseWaitingMediations(tx, linked ? [linked.id] : [], now);
          const settled =
            status === 'EFFECTIVE'
              ? await settleEffectiveAgreement(tx, current, found.agreement, now)
              : { set: {}, resolved: false };
          await recordStep(
            tx,
            current,
            step,
            status === 'EFFECTIVE' ? 'RESULT_FORMALISED' : 'NO_AGREEMENT_RECORDED',
            status === 'EFFECTIVE' ? 'Acordo assinado por todas as partes.' : 'Acordo recusado.',
            settled.set,
          );
          if (settled.resolved) {
            await recordAgreementResolution(
              tx,
              companyId,
              current,
              found.agreement,
              { kind: account.kind, id: account.id },
              now,
            );
          }
          if (recipient) {
            await enqueueNotification(tx, companyId, now, {
              recipient,
              ticketId: current.id,
              type: 'STATUS_CHANGED',
              content:
                status !== 'EFFECTIVE'
                  ? 'O acordo do chamado foi recusado.'
                  : settled.resolved && recipient.kind === 'CONSUMER'
                    ? RESOLVED_BY_AGREEMENT
                    : 'O acordo do chamado foi assinado por todas as partes e está em vigor.',
            });
          }
          // The consumer hears of the resolution and the survey even when they signed last.
          if (settled.resolved && recipient?.kind !== 'CONSUMER') {
            await enqueueNotification(tx, companyId, now, {
              recipient: { kind: 'CONSUMER', id: current.consumerId },
              ticketId: current.id,
              type: 'STATUS_CHANGED',
              content: RESOLVED_BY_AGREEMENT,
            });
          }
        }
        return {
          expired: false as const,
          response: {
            agreementId: found.agreement.id,
            party,
            accepted: body.accepted,
            acceptedAt: now.toISOString(),
            agreementStatus: status,
            pendingParties:
              status === 'PENDING'
                ? after.flatMap((a) => (a.accepted === null ? [a.party] : []))
                : [],
            signature: signatureEvidenceOf(answered),
          },
        };
      });
      if (outcome.expired) throw httpErrors.conflict('Agreement deadline has expired');
      return outcome.response;
    },
  );

  app.post(
    '/api/tickets/:id/no-agreement',
    {
      config: { access: { permission: 'MEDIATION_FORMALIZE' } },
      schema: { params: IdParam, body: NoAgreementRequest, response: { 201: NoAgreementResponse } },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const companyId = companyOf(request).id;
      const recorded = await withPublishedNotifications(app, companyId, async (tx) => {
        const current = (await readable(tx, request.params.id, account)).ticket;
        const active = await activeMediation(tx, current.id);
        requireCaseworker(account, current, active);
        requireStatus(current, IN_WORK);
        const [effective] = await tx
          .select({ id: agreement.id })
          .from(agreement)
          .where(and(eq(agreement.ticketId, current.id), eq(agreement.status, 'EFFECTIVE')))
          .limit(1);
        if (effective) {
          throw httpErrors.conflict('Cannot record no agreement after an agreement took effect');
        }
        const step = { companyId, account, now: new Date() };
        await expireAgreements(tx, current.id, step.now, { all: true });
        if (active) {
          // Re-read: expiring its agreement may have moved it back to IN_PROGRESS.
          const [fresh] = await tx.select().from(mediation).where(eq(mediation.id, active.id));
          if (fresh) {
            await updateMediation(tx, fresh, { status: 'CLOSED', closedAt: step.now }, step.now);
          }
          await closeMediationConversation(tx, current.id, step.now);
        }
        const backToService = current.status === 'IN_MEDIATION';
        await recordStep(
          tx,
          current,
          step,
          'NO_AGREEMENT_RECORDED',
          request.body.reason,
          backToService ? { status: 'IN_SERVICE' } : {},
        );
        await notifyConsumer(
          tx,
          current,
          step,
          backToService
            ? 'A mediação do seu chamado terminou sem acordo. O atendimento continua.'
            : 'Não houve acordo no seu chamado. O atendimento continua.',
        );
        return step.now;
      });
      return reply.code(201).send({
        ticketId: request.params.id,
        reason: request.body.reason,
        isAutomatic: false,
        registeredAt: recorded.toISOString(),
      });
    },
  );

  app.post(
    '/api/agreements/:id/external-envelope',
    {
      config: { access: { permission: 'MEDIATION_FORMALIZE' } },
      schema: { params: IdParam, response: { 200: ExternalEnvelopeResponse } },
    },
    async (request) => {
      const account = accountOf(request);
      const currentCompany = companyOf(request);
      const companyId = currentCompany.id;
      const context = await withPublishedNotifications(app, companyId, async (tx) => {
        const [found] = await tx
          .select({ agreement, ticket })
          .from(agreement)
          .innerJoin(ticket, eq(ticket.id, agreement.ticketId))
          .where(eq(agreement.id, request.params.id));
        if (!found || !canReadTicket(account, found.ticket)) {
          throw httpErrors.notFound('Agreement not found');
        }
        const [linked] = found.agreement.mediationId
          ? await tx.select().from(mediation).where(eq(mediation.id, found.agreement.mediationId))
          : [];
        requireCaseworker(account, found.ticket, linked);
        if (found.agreement.status !== 'PENDING') {
          throw httpErrors.conflict('Only pending agreements can be dispatched for signature');
        }
        return {
          agreement: found.agreement,
          trackingCode: found.ticket.trackingCode,
          companyName: currentCompany.tradeName || currentCompany.legalName,
        };
      });

      // Dispatch outside any DB transaction so external latency never holds a connection.
      const envelope = await signatures.createEnvelope({
        agreementId: context.agreement.id,
        ticketTrackingCode: context.trackingCode,
        companyName: context.companyName,
        terms: context.agreement.terms,
        termsHash: context.agreement.termsHash,
        acceptanceDeadlineAt: context.agreement.acceptanceDeadlineAt,
      });

      await withPublishedNotifications(app, companyId, async (tx) => {
        const updated = await tx
          .update(agreement)
          .set({
            signatureProvider: signatures.provider,
            externalEnvelopeId: envelope.externalEnvelopeId,
            externalSigningUrl: envelope.externalSigningUrl,
            externalStatus: envelope.externalStatus,
            version: context.agreement.version + 1,
          })
          .where(
            and(
              eq(agreement.id, context.agreement.id),
              eq(agreement.version, context.agreement.version),
            ),
          )
          .returning({ id: agreement.id });
        if (updated.length === 0) {
          throw httpErrors.conflict('Agreement changed; reload and try again');
        }
      });

      return {
        agreementId: context.agreement.id,
        provider: signatures.provider,
        externalEnvelopeId: envelope.externalEnvelopeId,
        externalSigningUrl: envelope.externalSigningUrl,
        externalStatus: envelope.externalStatus,
      };
    },
  );

  app.post(
    '/api/webhooks/signatures/:provider',
    {
      // External provider webhooks are authenticated by HMAC-SHA256 header, not browser session/CSRF.
      config: { access: 'signed-url', company: 'none' },
      preHandler: [webhookLimit],
      schema: {
        params: ProviderParam,
        body: ExternalSignatureWebhookRequest,
        response: { 200: z.object({ ok: z.boolean() }) },
      },
    },
    async (request) => {
      const header = request.headers['x-webhook-signature'] as string | undefined;
      if (!signatures.verifyWebhook(header, JSON.stringify(request.body))) {
        throw httpErrors.unauthorized('Invalid webhook signature');
      }
      const { provider } = request.params;
      // The HMAC secret belongs to the configured provider; a different :provider is never valid.
      if (provider !== signatures.provider) throw httpErrors.notFound('Envelope not found');
      const body = request.body;
      // Lookup across companies as table owner, then apply mutations inside withCompany RLS.
      const [ownerRow] = await app.db
        .select({ id: agreement.id, companyId: agreement.companyId })
        .from(agreement)
        .where(eq(agreement.externalEnvelopeId, body.envelopeId))
        .limit(1);
      if (!ownerRow) throw httpErrors.notFound('Envelope not found');

      await withPublishedNotifications(app, ownerRow.companyId, async (tx) => {
        const [found] = await tx
          .select({ agreement, ticket })
          .from(agreement)
          .innerJoin(ticket, eq(ticket.id, agreement.ticketId))
          .where(eq(agreement.id, ownerRow.id));
        if (!found || found.agreement.status !== 'PENDING') return;
        if (found.agreement.signatureProvider !== provider) {
          throw httpErrors.conflict('Envelope belongs to another signature provider');
        }

        // Server clock, not body.signedAt: the signing time is evidence and must not be client-chosen.
        const now = new Date();
        if (now > found.agreement.acceptanceDeadlineAt) {
          await expireAgreements(tx, found.ticket.id, now, { all: false });
          return;
        }
        const acceptances = await tx
          .select()
          .from(agreementAcceptance)
          .where(eq(agreementAcceptance.agreementId, found.agreement.id));
        const target = acceptances.find((a) => a.party === body.party);
        if (!target || target.accepted !== null) return;

        const accepted = body.status === 'SIGNED';
        const signerName = accepted
          ? body.signerName?.trim() ||
            (body.party === 'CONSUMER' ? 'Consumidor' : 'Representante da empresa')
          : null;
        const signerIdentifier =
          accepted && body.signerDocument ? maskDocument(body.signerDocument) : null;
        const signerDocumentHash =
          accepted && body.signerDocument ? hashDocument(body.signerDocument) : null;
        const signatureHash =
          accepted && signerName
            ? computeSignatureHash({
                agreementId: found.agreement.id,
                termsHash: found.agreement.termsHash,
                party: body.party,
                signerName,
                signerDocumentHash,
                ipAddress: null,
                signedAt: now.toISOString(),
                provider,
              })
            : null;

        const [answered] = await tx
          .update(agreementAcceptance)
          .set({
            accepted,
            acceptedAt: now,
            signerName,
            signerIdentifier,
            signerDocumentHash,
            signatureHash,
            signatureProvider: accepted ? provider : null,
            externalSignatureId: body.externalSignatureId ?? null,
            version: target.version + 1,
          })
          .where(
            and(
              eq(agreementAcceptance.id, target.id),
              eq(agreementAcceptance.version, target.version),
            ),
          )
          .returning();
        if (!answered) return;

        const after = acceptances.map((a) => (a.id === target.id ? answered : a));
        const nextStatus: Agreement['status'] = !accepted
          ? 'EXPIRED'
          : after.every((a) => a.accepted === true)
            ? 'EFFECTIVE'
            : 'PENDING';
        const nextExternalStatus =
          nextStatus === 'EFFECTIVE'
            ? ('SIGNED' as const)
            : body.status === 'DECLINED'
              ? ('DECLINED' as const)
              : body.status === 'EXPIRED'
                ? ('EXPIRED' as const)
                : ('PENDING' as const);

        const written = await tx
          .update(agreement)
          .set({
            status: nextStatus,
            effectiveAt: nextStatus === 'EFFECTIVE' ? now : null,
            externalStatus: nextExternalStatus,
            version: found.agreement.version + 1,
          })
          .where(
            and(
              eq(agreement.id, found.agreement.id),
              eq(agreement.version, found.agreement.version),
            ),
          )
          .returning({ id: agreement.id });
        // Rolls back the acceptance too; the provider retries the webhook.
        if (written.length === 0) throw httpErrors.conflict('Agreement changed; retry');

        if (nextStatus !== 'PENDING') {
          if (nextStatus === 'EXPIRED' && found.agreement.mediationId) {
            await releaseWaitingMediations(tx, [found.agreement.mediationId], now);
          }
          const settled =
            nextStatus === 'EFFECTIVE'
              ? await settleEffectiveAgreement(tx, found.ticket, found.agreement, now)
              : { set: {}, resolved: false };
          const touched = await tx
            .update(ticket)
            .set({ ...settled.set, version: found.ticket.version + 1, updatedAt: now })
            .where(and(eq(ticket.id, found.ticket.id), eq(ticket.version, found.ticket.version)))
            .returning({ id: ticket.id });
          // Rolls everything back; the provider retries the webhook.
          if (touched.length === 0) throw httpErrors.conflict('Ticket changed; retry');
          if (settled.resolved) {
            await recordAgreementResolution(
              tx,
              ownerRow.companyId,
              found.ticket,
              found.agreement,
              { kind: 'SYSTEM', id: null },
              now,
            );
            await enqueueNotification(tx, ownerRow.companyId, now, {
              recipient: { kind: 'CONSUMER', id: found.ticket.consumerId },
              ticketId: found.ticket.id,
              type: 'STATUS_CHANGED',
              content: RESOLVED_BY_AGREEMENT,
            });
          }
          await tx.insert(ticketEvent).values({
            id: randomUUID(),
            version: 0,
            companyId: ownerRow.companyId,
            ticketId: found.ticket.id,
            kind: nextStatus === 'EFFECTIVE' ? 'RESULT_FORMALISED' : 'NO_AGREEMENT_RECORDED',
            actorKind: 'SYSTEM',
            actorId: null,
            note:
              nextStatus === 'EFFECTIVE'
                ? `Acordo assinado via ${provider} por todas as partes.`
                : `Acordo encerrado via ${provider} (${body.status}).`,
            occurredAt: now,
          });
        }
      });

      return { ok: true };
    },
  );

  app.get(
    '/api/agreements/:id/pdf',
    {
      config: { company: 'query' },
      schema: { params: IdParam },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const currentCompany = companyOf(request);
      const companyId = currentCompany.id;
      const pdfData = await withPublishedNotifications(app, companyId, async (tx) => {
        const [found] = await tx
          .select({ agreement, ticket })
          .from(agreement)
          .innerJoin(ticket, eq(ticket.id, agreement.ticketId))
          .where(eq(agreement.id, request.params.id));
        if (!found || !canReadTicket(account, found.ticket)) {
          throw httpErrors.notFound('Agreement not found');
        }
        await expireAgreements(tx, found.ticket.id, new Date(), { all: false });
        const [refreshed] = await tx
          .select()
          .from(agreement)
          .where(eq(agreement.id, found.agreement.id));
        const row = refreshed ?? found.agreement;
        const acceptances = await tx
          .select()
          .from(agreementAcceptance)
          .where(eq(agreementAcceptance.agreementId, row.id));
        return {
          companyName: currentCompany.tradeName || currentCompany.legalName,
          ticketTrackingCode: found.ticket.trackingCode,
          agreement: agreementResponse(row, acceptances),
        };
      });

      const buffer = buildAgreementPdf(pdfData);
      const safeCode = pdfData.ticketTrackingCode.replace(/[^A-Za-z0-9-]/g, '');
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="acordo-${safeCode}.pdf"`)
        .send(buffer);
    },
  );
};
