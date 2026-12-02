import { createHash, randomUUID } from 'node:crypto';

import {
  AcceptAgreementResponse,
  AgreementResponse,
  ConversationList,
  MediationList,
  MediationPage,
  MediationResponse,
  MediationSettingsResponse,
  NoAgreementResponse,
  NotificationPage,
  SatisfactionResponse,
  SubmitTicketResponse,
  TicketEventList,
  TicketResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { agreement, conversation, mediation } from '../src/db/schema';
import { expireOverdueMediations } from '../src/modules/mediation/deadlines';
import { signInConsumer, signInEmployee } from './support/admin';
import {
  insertCategory,
  insertCompany,
  insertEmployee,
  insertSector,
  violatedConstraint,
} from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const AgreementList = z.array(AgreementResponse);
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const inADay = () => new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

describe('mediation', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  /** A chamado in service with mediator A, plus staff to act on it. */
  async function world() {
    const companyId = harness.company.id;
    const db = harness.db;
    const sectorA = await insertSector(db, companyId, 'Atendimento');
    const sectorB = await insertSector(db, companyId, 'Financeiro');
    const selected = await insertCategory(db, companyId, 'Cobrança');
    const staff = async (
      code: 'MEDIATOR' | 'MANAGER' | 'ADMIN',
      cpf: string,
      sectorId: string | null,
    ) => {
      const row = await insertEmployee(db, {
        companyId,
        cpf,
        code,
        sectorId,
        name: `${code} ${cpf}`,
      });
      return { row, browser: await signInEmployee(harness, row.id) };
    };
    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Cobrança em dobro',
    });
    expect(filed.statusCode).toBe(201);
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
    const w = {
      ticketId,
      consumer,
      sectorA,
      mediatorA: await staff('MEDIATOR', '20000000001', sectorA.id),
      mediatorB: await staff('MEDIATOR', '20000000002', sectorB.id),
      managerA: await staff('MANAGER', '20000000003', sectorA.id),
      admin: await staff('ADMIN', '20000000004', null),
    };
    expect(
      (await act(w.admin.browser, ticketId, 'route', { sectorId: sectorA.id })).statusCode,
    ).toBe(200);
    expect(
      (await act(w.managerA.browser, ticketId, 'assign', { assigneeId: w.mediatorA.row.id }))
        .statusCode,
    ).toBe(200);
    return w;
  }

  const act = (browser: Browser, ticketId: string, action: string, payload: object = {}) =>
    browser.post(`/api/tickets/${ticketId}/${action}`, payload);
  const status = async (browser: Browser, ticketId: string) =>
    TicketResponse.parse((await browser.get(`/api/tickets/${ticketId}`)).json()).status;
  const events = async (browser: Browser, ticketId: string) =>
    TicketEventList.parse((await browser.get(`/api/tickets/${ticketId}/events`)).json()).map(
      (event) => event.kind,
    );

  /** Forwards the chamado and has mediator A take the mediation. */
  async function inMediation(w: Awaited<ReturnType<typeof world>>) {
    const forwarded = await act(w.mediatorA.browser, w.ticketId, 'mediations', {
      note: 'Caso complexo',
    });
    expect(forwarded.statusCode).toBe(201);
    const { id } = MediationResponse.parse(forwarded.json());
    const accepted = await w.mediatorA.browser.post(`/api/mediations/${id}/accept`);
    expect(accepted.statusCode).toBe(200);
    return MediationResponse.parse(accepted.json());
  }

  describe('resolution path', () => {
    it('moves a chamado between negotiation, other and mediation', async () => {
      const w = await world();
      const negotiating = await act(w.mediatorA.browser, w.ticketId, 'resolution-path', {
        path: 'NEGOTIATION',
        note: 'Proposta de estorno',
      });
      expect(negotiating.statusCode).toBe(200);
      expect(TicketResponse.parse(negotiating.json())).toMatchObject({
        status: 'IN_NEGOTIATION',
        resolutionPath: 'NEGOTIATION',
      });
      expect(
        (await act(w.mediatorA.browser, w.ticketId, 'resolution-path', { path: 'NEGOTIATION' }))
          .statusCode,
      ).toBe(409);

      const other = await act(w.mediatorA.browser, w.ticketId, 'resolution-path', {
        path: 'OTHER',
      });
      expect(TicketResponse.parse(other.json())).toMatchObject({
        status: 'IN_SERVICE',
        resolutionPath: 'OTHER',
      });
      expect(
        (await act(w.mediatorA.browser, w.ticketId, 'resolution-path', { path: 'OTHER' }))
          .statusCode,
      ).toBe(409);

      const mediating = await act(w.mediatorA.browser, w.ticketId, 'resolution-path', {
        path: 'MEDIATION',
      });
      expect(TicketResponse.parse(mediating.json())).toMatchObject({
        status: 'IN_MEDIATION',
        resolutionPath: 'MEDIATION',
      });
      // Never in mediation without the mediation it is in.
      const listed = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(listed).toMatchObject([{ status: 'FORWARDED', mediatorId: null }]);
      // Once in mediation, the path is changed by the mediation, not here.
      expect(
        (await act(w.mediatorA.browser, w.ticketId, 'resolution-path', { path: 'OTHER' }))
          .statusCode,
      ).toBe(409);

      expect(await events(w.consumer, w.ticketId)).toEqual([
        'SUBMITTED',
        'ROUTED',
        'ASSIGNED',
        'RESOLUTION_PATH_CHOSEN',
        'RESOLUTION_PATH_CHOSEN',
        'RESOLUTION_PATH_CHOSEN',
      ]);
      const notices = NotificationPage.parse((await w.consumer.get('/api/notifications')).json());
      expect(notices.data.map((n) => n.content)).toEqual(
        expect.arrayContaining([
          'Seu chamado entrou em negociação.',
          'Seu chamado foi encaminhado para mediação.',
        ]),
      );
    });

    it('is refused before service and to staff who do not work the case', async () => {
      const w = await world();
      const consumer = await signInConsumer(harness);
      expect(
        (await act(consumer, w.ticketId, 'resolution-path', { path: 'NEGOTIATION' })).statusCode,
      ).toBe(403);
      // Mediator B neither works nor sees it.
      expect(
        (await act(w.mediatorB.browser, w.ticketId, 'resolution-path', { path: 'NEGOTIATION' }))
          .statusCode,
      ).toBe(404);
      const fresh = await consumer.post('/api/tickets', {
        type: 'RECLAMACAO',
        categoryId: (await insertCategory(harness.db, harness.company.id, 'Outra')).id,
        problem: 'Outro',
      });
      const submitted = SubmitTicketResponse.parse(fresh.json()).ticket.id;
      expect(
        (await act(w.admin.browser, submitted, 'resolution-path', { path: 'NEGOTIATION' }))
          .statusCode,
      ).toBe(409);
    });
  });

  describe('forwarding and taking a mediation', () => {
    it('forwards once, lists it for whoever reads the chamado, and opens its conversation on accept', async () => {
      const w = await world();
      const forwarded = await act(w.mediatorA.browser, w.ticketId, 'mediations', {});
      expect(forwarded.statusCode).toBe(201);
      const created = MediationResponse.parse(forwarded.json());
      expect(created).toMatchObject({ status: 'FORWARDED', ticketId: w.ticketId });
      expect(await status(w.consumer, w.ticketId)).toBe('IN_MEDIATION');

      // One active mediation per chamado.
      expect((await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).statusCode).toBe(409);
      expect(
        await violatedConstraint(
          harness.db.insert(mediation).values({
            id: randomUUID(),
            version: 0,
            companyId: harness.company.id,
            ticketId: w.ticketId,
            status: 'IN_PROGRESS',
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
      ).toBe('mediation_one_active_per_ticket');

      const page = MediationPage.parse((await w.admin.browser.get('/api/mediations')).json());
      expect(page.data.map((m) => m.id)).toEqual([created.id]);
      expect(
        MediationPage.parse((await w.admin.browser.get('/api/mediations?status=CLOSED')).json())
          .pagination.total,
      ).toBe(0);
      // Out of mediator B's reach, and no list for consumers.
      expect(
        MediationPage.parse((await w.mediatorB.browser.get('/api/mediations')).json()).pagination
          .total,
      ).toBe(0);
      expect((await w.consumer.get('/api/mediations')).statusCode).toBe(403);
      expect(
        (await w.mediatorB.browser.post(`/api/mediations/${created.id}/accept`)).statusCode,
      ).toBe(404);

      const accepted = await w.mediatorA.browser.post(`/api/mediations/${created.id}/accept`);
      expect(accepted.statusCode).toBe(200);
      const taken = MediationResponse.parse(accepted.json());
      expect(taken).toMatchObject({ status: 'IN_PROGRESS', mediatorId: w.mediatorA.row.id });
      expect(taken.startedAt).not.toBeNull();
      expect(
        (await w.mediatorA.browser.post(`/api/mediations/${created.id}/accept`)).statusCode,
      ).toBe(409);

      const threads = ConversationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/conversations`)).json(),
      );
      const thread = threads.find((c) => c.type === 'MEDIATION');
      expect(thread).toMatchObject({ id: taken.conversationId, closedAt: null });
      expect(
        (
          await w.mediatorA.browser.post(`/api/conversations/${thread!.id}/messages`, {
            content: 'Vamos conversar',
            attachmentIds: [],
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await w.consumer.post(`/api/conversations/${thread!.id}/messages`, {
            content: 'Certo',
            attachmentIds: [],
          })
        ).statusCode,
      ).toBe(201);
      const staffNotices = NotificationPage.parse(
        (await w.mediatorA.browser.get('/api/notifications')).json(),
      );
      expect(staffNotices.data.some((n) => n.type === 'NEW_MESSAGE')).toBe(true);
      const notices = NotificationPage.parse((await w.consumer.get('/api/notifications')).json());
      expect(notices.data.some((n) => n.type === 'MEDIATION_STARTED')).toBe(true);
    });

    it('lets a mediator who is not the assignee speak in the mediation they took', async () => {
      const w = await world();
      const forwarded = MediationResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).json(),
      );
      // The manager reads the sector's chamados, takes the mediation, and keeps mediator A assigned.
      const accepted = MediationResponse.parse(
        (await w.managerA.browser.post(`/api/mediations/${forwarded.id}/accept`)).json(),
      );
      expect(accepted.mediatorId).toBe(w.managerA.row.id);
      const ticket = TicketResponse.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}`)).json(),
      );
      expect(ticket.assignee?.id).toBe(w.mediatorA.row.id);
      await w.consumer.post(`/api/conversations/${accepted.conversationId}/messages`, {
        content: 'Olá',
        attachmentIds: [],
      });
      const managerNotices = NotificationPage.parse(
        (await w.managerA.browser.get('/api/notifications')).json(),
      );
      expect(managerNotices.data.filter((n) => n.type === 'NEW_MESSAGE')).toHaveLength(1);
    });

    it('returns a refused mediation to service and reopens the conversation for the next one', async () => {
      const w = await world();
      const first = await inMediation(w);
      const closed = await w.mediatorA.browser.post(`/api/mediations/${first.id}/close`, {
        outcome: 'NO_AGREEMENT',
      });
      expect(closed.statusCode).toBe(200);
      expect(MediationResponse.parse(closed.json())).toMatchObject({ status: 'CLOSED' });
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');
      const [shut] = await harness.db
        .select()
        .from(conversation)
        .where(eq(conversation.id, first.conversationId!));
      expect(shut!.closedAt).not.toBeNull();
      expect(
        (
          await w.consumer.post(`/api/conversations/${first.conversationId}/messages`, {
            content: 'Ainda aqui?',
            attachmentIds: [],
          })
        ).statusCode,
      ).toBe(409);

      const second = MediationResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).json(),
      );
      const refusedEmpty = await w.mediatorA.browser.post(`/api/mediations/${second.id}/refuse`, {
        justification: '',
      });
      expect(refusedEmpty.statusCode).toBe(400);
      const refused = await w.mediatorA.browser.post(`/api/mediations/${second.id}/refuse`, {
        justification: 'Fora do escopo da mediação',
      });
      expect(MediationResponse.parse(refused.json())).toMatchObject({
        status: 'REFUSED',
        refusalJustification: 'Fora do escopo da mediação',
      });
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');

      const third = await inMediation(w);
      expect(third.conversationId).toBe(first.conversationId);
      expect(
        (
          await w.consumer.post(`/api/conversations/${third.conversationId}/messages`, {
            content: 'De volta',
            attachmentIds: [],
          })
        ).statusCode,
      ).toBe(201);
      expect(await events(w.consumer, w.ticketId)).toEqual([
        'SUBMITTED',
        'ROUTED',
        'ASSIGNED',
        'RESOLUTION_PATH_CHOSEN',
        'MEDIATION_ACCEPTED',
        'NO_AGREEMENT_RECORDED',
        'RESOLUTION_PATH_CHOSEN',
        'MEDIATION_REFUSED',
        'RESOLUTION_PATH_CHOSEN',
        'MEDIATION_ACCEPTED',
      ]);
    });

    it('resolves the chamado once an agreement takes effect, opening the survey', async () => {
      const w = await world();
      const running = await inMediation(w);
      const resolve = () =>
        act(w.mediatorA.browser, w.ticketId, 'resolve', {
          resolutionPath: 'MEDIATION',
          resolution: 'Acordo cumprido.',
        });
      expect((await resolve()).statusCode).toBe(409);
      // Cannot close with AGREEMENT until an agreement has actually taken effect.
      expect(
        (
          await w.mediatorA.browser.post(`/api/mediations/${running.id}/close`, {
            outcome: 'AGREEMENT',
          })
        ).statusCode,
      ).toBe(409);
      // Only the mediator, the assignee or a supervisor closes it.
      const outsider = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: '20000000009',
        code: 'MEDIATOR',
        sectorId: w.sectorA.id,
      });
      expect(
        (
          await (
            await signInEmployee(harness, outsider.id)
          ).post(`/api/mediations/${running.id}/close`, { outcome: 'AGREEMENT' })
        ).statusCode,
      ).toBe(404);

      const terms = 'Acordo formalizado entre as partes.';
      const proposal = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms,
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      expect(
        (
          await w.mediatorA.browser.post(`/api/agreements/${proposal.id}/accept`, {
            accepted: true,
            termsHash: sha(terms),
            signerName: 'Mediador A',
            consentConfirmed: true,
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await w.consumer.post(`/api/agreements/${proposal.id}/accept`, {
            accepted: true,
            termsHash: sha(terms),
            signerName: 'Consumidor Teste',
            consentConfirmed: true,
          })
        ).statusCode,
      ).toBe(200);
      // The agreement in effect resolved the chamado with its terms and ended the mediation.
      const resolved = TicketResponse.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}`)).json(),
      );
      expect(resolved).toMatchObject({
        status: 'RESOLVED',
        resolution: terms,
        resolutionPath: 'MEDIATION',
      });
      const [ended] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(ended!.status).toBe('CLOSED');
      const [talk] = await harness.db
        .select()
        .from(conversation)
        .where(eq(conversation.id, ended!.conversationId!));
      expect(talk?.closedAt).not.toBeNull();
      expect((await events(w.consumer, w.ticketId)).slice(-2)).toStrictEqual([
        'RESULT_FORMALISED',
        'RESOLVED',
      ]);
      const survey = SatisfactionResponse.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/satisfaction`)).json(),
      );
      expect(survey.status).toBe('PENDING');
      const notices = NotificationPage.parse((await w.consumer.get('/api/notifications')).json());
      expect(
        notices.data.some((n) => n.content.includes('acordo do seu chamado está em vigor')),
      ).toBe(true);

      // Nothing about the mediation can change any more.
      for (const outcome of ['AGREEMENT', 'NO_AGREEMENT']) {
        expect(
          (await w.mediatorA.browser.post(`/api/mediations/${running.id}/close`, { outcome }))
            .statusCode,
        ).toBe(409);
      }
      expect(
        (await act(w.mediatorA.browser, w.ticketId, 'no-agreement', { reason: 'NO_AGREEMENT' }))
          .statusCode,
      ).toBe(409);
      expect((await resolve()).statusCode).toBe(409);

      // A supervisor may still reopen it (the mediator alone may not, as for any resolution).
      const reopened = await act(w.managerA.browser, w.ticketId, 'reopen', {
        reason: 'O acordo não foi cumprido.',
      });
      expect(reopened.statusCode).toBe(200);
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');
    });
  });

  describe('agreements', () => {
    it('takes effect once the consumer accepts the exact terms', async () => {
      const w = await world();
      const running = await inMediation(w);
      const terms = 'A empresa estorna R$ 100 em 5 dias.';
      expect(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms,
            acceptanceDeadlineAt: new Date(Date.now() - 1000).toISOString(),
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (await act(w.consumer, w.ticketId, 'agreements', { terms, acceptanceDeadlineAt: inADay() }))
          .statusCode,
      ).toBe(403);
      const created = await act(w.mediatorA.browser, w.ticketId, 'agreements', {
        terms,
        acceptanceDeadlineAt: inADay(),
      });
      expect(created.statusCode).toBe(201);
      const proposal = AgreementResponse.parse(created.json());
      expect(proposal).toMatchObject({
        status: 'PENDING',
        mediationId: running.id,
        termsHash: sha(terms),
        signatureProvider: 'INTERNAL',
        externalStatus: 'NONE',
        acceptances: [
          { party: 'COMPANY', accepted: null, acceptedAt: null, signature: null },
          { party: 'CONSUMER', accepted: null, acceptedAt: null, signature: null },
        ],
      });
      const [waiting] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(waiting!.status).toBe('AGREEMENT_PENDING');
      expect(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms: 'Outra',
            acceptanceDeadlineAt: inADay(),
          })
        ).statusCode,
      ).toBe(409);
      expect(
        await violatedConstraint(
          harness.db.insert(agreement).values({
            id: randomUUID(),
            version: 0,
            companyId: harness.company.id,
            ticketId: w.ticketId,
            mediationId: running.id,
            terms: 'Duplicado',
            termsHash: sha('Duplicado'),
            status: 'PENDING',
            acceptanceDeadlineAt: new Date(inADay()),
            createdAt: new Date(),
          }),
        ),
      ).toBe('agreement_one_pending_per_ticket');

      const answer = (browser: Browser, payload: object) =>
        browser.post(`/api/agreements/${proposal.id}/accept`, payload);
      expect(
        (await answer(w.consumer, { accepted: true, termsHash: sha('outro') })).statusCode,
      ).toBe(409);
      expect(
        (await answer(w.mediatorB.browser, { accepted: true, termsHash: sha(terms) })).statusCode,
      ).toBe(404);
      // Company signs explicitly first: agreement remains PENDING awaiting CONSUMER.
      const companySigned = await answer(w.mediatorA.browser, {
        accepted: true,
        termsHash: sha(terms),
        signerName: 'Mediador A',
        signerDocument: '123.456.789-00',
        consentConfirmed: true,
      });
      expect(companySigned.statusCode).toBe(200);
      expect(AcceptAgreementResponse.parse(companySigned.json())).toMatchObject({
        agreementId: proposal.id,
        party: 'COMPANY',
        accepted: true,
        agreementStatus: 'PENDING',
        pendingParties: ['CONSUMER'],
        signature: {
          signerName: 'Mediador A',
          signerIdentifier: '***.456.789-**',
          provider: 'INTERNAL',
        },
      });
      // Company cannot sign twice.
      expect(
        (await answer(w.mediatorA.browser, { accepted: true, termsHash: sha(terms) })).statusCode,
      ).toBe(409);

      // Consumer signs with cryptographic evidence: agreement becomes EFFECTIVE.
      const accepted = await answer(w.consumer, {
        accepted: true,
        termsHash: sha(terms).toUpperCase(),
        signerName: 'Ana Consumidora',
        signerDocument: '987.654.321-11',
        consentConfirmed: true,
      });
      expect(accepted.statusCode).toBe(200);
      expect(AcceptAgreementResponse.parse(accepted.json())).toMatchObject({
        agreementId: proposal.id,
        party: 'CONSUMER',
        accepted: true,
        agreementStatus: 'EFFECTIVE',
        pendingParties: [],
        signature: {
          signerName: 'Ana Consumidora',
          signerIdentifier: '***.654.321-**',
          provider: 'INTERNAL',
        },
      });
      expect((await answer(w.consumer, { accepted: true, termsHash: sha(terms) })).statusCode).toBe(
        409,
      );
      const [listed] = AgreementList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/agreements`)).json(),
      );
      expect(listed).toMatchObject({
        status: 'EFFECTIVE',
        acceptances: [{ accepted: true }, { accepted: true }],
      });
      expect(listed!.effectiveAt).not.toBeNull();
      expect(listed!.acceptances[0]!.signature?.signatureHash).toMatch(/^[0-9a-f]{64}$/);
      expect(listed!.acceptances[1]!.signature?.signatureHash).toMatch(/^[0-9a-f]{64}$/);

      // Formal PDF receipt is downloadable by authorized parties and hidden (404) from outsiders.
      const pdfRes = await w.consumer.get(`/api/agreements/${proposal.id}/pdf`);
      expect(pdfRes.statusCode).toBe(200);
      expect(pdfRes.headers['content-type']).toContain('application/pdf');
      expect(pdfRes.rawPayload.subarray(0, 8).toString('latin1')).toBe('%PDF-1.4');
      expect((await w.mediatorB.browser.get(`/api/agreements/${proposal.id}/pdf`)).statusCode).toBe(
        404,
      );

      expect(await events(w.consumer, w.ticketId)).toEqual(
        expect.arrayContaining(['AGREEMENT_RECORDED', 'RESULT_FORMALISED']),
      );
      const staffNotices = NotificationPage.parse(
        (await w.mediatorA.browser.get('/api/notifications')).json(),
      );
      expect(staffNotices.data.map((n) => n.content)).toContain(
        'O acordo do chamado foi assinado por todas as partes e está em vigor.',
      );
    });

    it('expires a refused agreement and returns the mediation to progress', async () => {
      const w = await world();
      await inMediation(w);
      const terms = 'Troca do produto.';
      const proposal = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms,
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      const refused = await w.consumer.post(`/api/agreements/${proposal.id}/accept`, {
        accepted: false,
        termsHash: sha(terms),
      });
      expect(AcceptAgreementResponse.parse(refused.json())).toMatchObject({
        accepted: false,
        agreementStatus: 'EXPIRED',
      });
      const [running] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(running!.status).toBe('IN_PROGRESS');
      expect(await events(w.consumer, w.ticketId)).toContain('NO_AGREEMENT_RECORDED');
    });

    it('records an expired deadline even though the late acceptance is refused', async () => {
      const w = await world();
      await inMediation(w);
      const terms = 'Desconto na próxima fatura.';
      const proposal = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms,
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      await harness.db
        .update(agreement)
        .set({ acceptanceDeadlineAt: new Date(Date.now() - 1000) })
        .where(eq(agreement.id, proposal.id));
      const late = await w.consumer.post(`/api/agreements/${proposal.id}/accept`, {
        accepted: true,
        termsHash: sha(terms),
      });
      expect(late.statusCode).toBe(409);
      expect(late.json()).toMatchObject({ message: 'Agreement deadline has expired' });
      const [row] = await harness.db.select().from(agreement).where(eq(agreement.id, proposal.id));
      expect(row!.status).toBe('EXPIRED');
      const [running] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(running!.status).toBe('IN_PROGRESS');
    });

    it('expires an overdue agreement when the list is read', async () => {
      const w = await world();
      // Direct negotiation: no mediation to link.
      await act(w.mediatorA.browser, w.ticketId, 'resolution-path', { path: 'NEGOTIATION' });
      const proposal = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms: 'Reembolso integral.',
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      expect(proposal.mediationId).toBeNull();
      await harness.db
        .update(agreement)
        .set({ acceptanceDeadlineAt: new Date(Date.now() - 1000) })
        .where(eq(agreement.id, proposal.id));
      const [listed] = AgreementList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/agreements`)).json(),
      );
      expect(listed!.status).toBe('EXPIRED');
    });

    it('creates a replacement agreement and keeps the mediation in AGREEMENT_PENDING after unseen expiry', async () => {
      const w = await world();
      await inMediation(w);
      const first = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms: 'Primeira proposta.',
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      await harness.db
        .update(agreement)
        .set({ acceptanceDeadlineAt: new Date(Date.now() - 1000) })
        .where(eq(agreement.id, first.id));

      // Without reading GET first, posting a replacement expires the overdue one and moves the
      // mediation back from IN_PROGRESS to AGREEMENT_PENDING.
      const replacement = await act(w.mediatorA.browser, w.ticketId, 'agreements', {
        terms: 'Segunda proposta.',
        acceptanceDeadlineAt: inADay(),
      });
      expect(replacement.statusCode).toBe(201);
      expect(AgreementResponse.parse(replacement.json()).status).toBe('PENDING');
      const [waiting] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(waiting!.status).toBe('AGREEMENT_PENDING');
    });
  });

  describe('deadlines', () => {
    const DAY = 86_400_000;
    const settings = async (browser: Browser) =>
      MediationSettingsResponse.parse((await browser.get('/api/admin/mediation-settings')).json());

    it('lets an administrator set them, ten days by default', async () => {
      const w = await world();
      expect(await settings(w.admin.browser)).toStrictEqual({
        responseDays: 10,
        agreementAcceptanceDays: 10,
        version: null,
      });
      const put = (payload: object) =>
        w.admin.browser.send(
          { method: 'PUT', url: '/api/admin/mediation-settings', payload },
          true,
        );
      expect((await put({ responseDays: 3, agreementAcceptanceDays: 5 })).statusCode).toBe(200);
      expect(await settings(w.admin.browser)).toStrictEqual({
        responseDays: 3,
        agreementAcceptanceDays: 5,
        version: 0,
      });
      expect((await put({ responseDays: 0, agreementAcceptanceDays: 5 })).statusCode).toBe(400);
      expect((await put({ responseDays: 91, agreementAcceptanceDays: 5 })).statusCode).toBe(400);
      const stale = await put({ responseDays: 4, agreementAcceptanceDays: 5, version: 7 });
      expect(stale.statusCode).toBe(409);
      expect((await w.mediatorA.browser.get('/api/admin/mediation-settings')).statusCode).toBe(403);
    });

    it('dates a forwarded mediation and an agreement without a deadline by the settings', async () => {
      const w = await world();
      await w.admin.browser.send(
        {
          method: 'PUT',
          url: '/api/admin/mediation-settings',
          payload: { responseDays: 3, agreementAcceptanceDays: 5 },
        },
        true,
      );
      const before = Date.now();
      const forwarded = MediationResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).json(),
      );
      const due = Date.parse(forwarded.responseDeadlineAt!);
      expect(due - before).toBeGreaterThan(3 * DAY - 2 * 3_600_000);
      expect(due - before).toBeLessThan(3 * DAY + 2 * 3_600_000);

      await w.mediatorA.browser.post(`/api/mediations/${forwarded.id}/accept`);
      const proposal = AgreementResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'agreements', { terms: 'Estorno.' })).json(),
      );
      const signBy = Date.parse(proposal.acceptanceDeadlineAt);
      expect(signBy - before).toBeGreaterThan(5 * DAY - 2 * 3_600_000);
      expect(signBy - before).toBeLessThan(5 * DAY + 2 * 3_600_000);
    });

    it('expires a mediation nobody took up, returning the chamado to service', async () => {
      const w = await world();
      const forwarded = MediationResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).json(),
      );
      expect(await status(w.consumer, w.ticketId)).toBe('IN_MEDIATION');
      // Not yet due: the sweep leaves it alone.
      expect(await expireOverdueMediations(harness.db)).toBe(0);

      const later = new Date(Date.parse(forwarded.responseDeadlineAt!) + 1000);
      expect(await expireOverdueMediations(harness.db, later)).toBe(1);
      expect(await expireOverdueMediations(harness.db, later)).toBe(0);

      const [ended] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(ended!.status).toBe('DEADLINE_EXPIRED');
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');
      expect((await events(w.consumer, w.ticketId)).at(-1)).toBe('NO_AGREEMENT_RECORDED');
      // A new mediation may be forwarded afterwards.
      expect((await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).statusCode).toBe(201);
    });

    it('refuses to take up a mediation past its deadline, and expires it', async () => {
      const w = await world();
      const forwarded = MediationResponse.parse(
        (await act(w.mediatorA.browser, w.ticketId, 'mediations', {})).json(),
      );
      await harness.db
        .update(mediation)
        .set({ responseDeadlineAt: new Date(Date.now() - 1000) })
        .where(eq(mediation.id, forwarded.id));
      const late = await w.mediatorA.browser.post(`/api/mediations/${forwarded.id}/accept`);
      expect(late.statusCode).toBe(409);
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');
    });
  });

  describe('no agreement', () => {
    it('closes the open mediation, expires pending terms and returns the chamado to service', async () => {
      const w = await world();
      const running = await inMediation(w);
      const proposal = AgreementResponse.parse(
        (
          await act(w.mediatorA.browser, w.ticketId, 'agreements', {
            terms: 'Crédito em conta.',
            acceptanceDeadlineAt: inADay(),
          })
        ).json(),
      );
      expect(
        (await act(w.consumer, w.ticketId, 'no-agreement', { reason: 'NO_AGREEMENT' })).statusCode,
      ).toBe(403);
      const recorded = await act(w.mediatorA.browser, w.ticketId, 'no-agreement', {
        reason: 'PARTY_REFUSAL',
      });
      expect(recorded.statusCode).toBe(201);
      expect(NoAgreementResponse.parse(recorded.json())).toMatchObject({
        ticketId: w.ticketId,
        reason: 'PARTY_REFUSAL',
        isAutomatic: false,
      });
      expect(await status(w.consumer, w.ticketId)).toBe('IN_SERVICE');
      const [closed] = MediationList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/mediations`)).json(),
      );
      expect(closed).toMatchObject({ id: running.id, status: 'CLOSED' });
      const [expired] = AgreementList.parse(
        (await w.consumer.get(`/api/tickets/${w.ticketId}/agreements`)).json(),
      );
      expect(expired).toMatchObject({ id: proposal.id, status: 'EXPIRED' });
      expect(
        (
          await act(w.mediatorA.browser, w.ticketId, 'resolve', {
            resolutionPath: 'OTHER',
            resolution: 'Encerrado sem acordo.',
          })
        ).statusCode,
      ).toBe(200);
      // Nothing to record on a resolved chamado.
      expect(
        (await act(w.mediatorA.browser, w.ticketId, 'no-agreement', { reason: 'NO_AGREEMENT' }))
          .statusCode,
      ).toBe(409);
    });
  });

  it('keeps another company out of a mediation and its agreements', async () => {
    const w = await world();
    const running = await inMediation(w);
    const proposal = AgreementResponse.parse(
      (
        await act(w.mediatorA.browser, w.ticketId, 'agreements', {
          terms: 'Termo.',
          acceptanceDeadlineAt: inADay(),
        })
      ).json(),
    );
    const other = await insertCompany(harness.db, 'other-company');
    const intruderRow = await insertEmployee(harness.db, {
      companyId: other.id,
      cpf: '30000000001',
      code: 'ADMIN',
    });
    const intruder = new Browser(harness.app, other.slug);
    expect((await intruder.get(`/__test/sign-in/employee/${intruderRow.id}`)).statusCode).toBe(204);
    await intruder.csrf();
    expect(
      (await intruder.post(`/api/mediations/${running.id}/close`, { outcome: 'AGREEMENT' }))
        .statusCode,
    ).toBe(404);
    expect(
      (
        await intruder.post(`/api/agreements/${proposal.id}/accept`, {
          accepted: true,
          termsHash: proposal.termsHash,
        })
      ).statusCode,
    ).toBe(404);
    expect((await intruder.get(`/api/tickets/${w.ticketId}/mediations`)).statusCode).toBe(404);
    expect(
      MediationPage.parse((await intruder.get('/api/mediations')).json()).pagination.total,
    ).toBe(0);
  });
});
