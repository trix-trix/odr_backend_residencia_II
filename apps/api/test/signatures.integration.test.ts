import { createHmac } from 'node:crypto';

import {
  AgreementResponse,
  ComplaintAssistResponse,
  ExternalEnvelopeResponse,
  SatisfactionResponse,
  SignatureProviderStatusResponse,
  TicketEventList,
  TicketResponse,
} from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertEmployee, insertSector } from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

const WEBHOOK_SECRET = 'test-signature-webhook-secret-12345';

describe('External signature provider, webhooks, and offensive-language gate', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await startHarness({
      AI_PROVIDER: 'mock',
      SIGNATURE_PROVIDER: 'CLICKSIGN',
      SIGNATURE_WEBHOOK_SECRET: WEBHOOK_SECRET,
    });
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness.close();
  });

  it('rejects offensive complaints on POST /api/tickets and accepts the sanitized AI suggestion', async () => {
    const category = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const consumer = await signInConsumer(harness);

    const offensive = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Essa empresa idiota e merda me cobrou errado.',
    });
    expect(offensive.statusCode).toBe(400);
    const offensiveBody = offensive.json<{ fieldErrors?: { problem?: string } }>();
    expect(offensiveBody.fieldErrors?.problem).toContain('palavras ofensivas');

    const assisted = await consumer.post('/api/ai/complaint-assist', {
      problem: 'Essa empresa idiota e merda me cobrou errado.',
    });
    expect(assisted.statusCode).toBe(200);
    const suggestion = ComplaintAssistResponse.parse(assisted.json());
    expect(suggestion.moderation.status).toBe('CAUTION');
    expect(suggestion.improvedProblem.toLowerCase()).not.toContain('idiota');
    expect(suggestion.improvedProblem.toLowerCase()).not.toContain('merda');

    const submitted = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: suggestion.improvedProblem,
    });
    expect(submitted.statusCode).toBe(201);
  });

  it('dispatches external signature envelopes and completes agreement via HMAC-signed webhooks', async () => {
    const sector = await insertSector(harness.db, harness.company.id, 'Mediação');
    const category = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const mediatorRow = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '30000000001',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const adminRow = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '30000000002',
      code: 'ADMIN',
      sectorId: sector.id,
    });

    const consumer = await signInConsumer(harness);
    const mediator = await signInEmployee(harness, mediatorRow.id);
    const admin = await signInEmployee(harness, adminRow.id);

    const statusRes = await mediator.get('/api/signatures/status');
    expect(statusRes.statusCode).toBe(200);
    expect(SignatureProviderStatusResponse.parse(statusRes.json())).toEqual({
      provider: 'CLICKSIGN',
      externalEnabled: true,
    });

    const createdTicket = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Cobrança indevida na fatura de outubro.',
    });
    expect(createdTicket.statusCode).toBe(201);
    const ticketId = createdTicket.json<{ ticket: { id: string } }>().ticket.id;

    expect(
      (await admin.post(`/api/tickets/${ticketId}/route`, { sectorId: sector.id })).statusCode,
    ).toBe(200);
    expect(
      (await admin.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediatorRow.id }))
        .statusCode,
    ).toBe(200);

    const createdAgreement = await mediator.post(`/api/tickets/${ticketId}/agreements`, {
      terms: 'Estorno integral de R$ 250,00 em até 5 dias úteis.',
      acceptanceDeadlineAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(createdAgreement.statusCode).toBe(201);
    const agreementObj = AgreementResponse.parse(createdAgreement.json());

    const envelopeRes = await mediator.post(`/api/agreements/${agreementObj.id}/external-envelope`);
    expect(envelopeRes.statusCode).toBe(200);
    const envelope = ExternalEnvelopeResponse.parse(envelopeRes.json());
    expect(envelope.provider).toBe('CLICKSIGN');
    expect(envelope.externalStatus).toBe('PENDING');

    const signWebhook = (payload: object) =>
      createHmac('sha256', WEBHOOK_SECRET).update(JSON.stringify(payload)).digest('hex');

    // Unsigned / wrong secret webhook is rejected with 401.
    const badWebhook = await harness.app.inject({
      method: 'POST',
      url: '/api/webhooks/signatures/CLICKSIGN',
      headers: { 'x-webhook-signature': 'invalid' },
      payload: {
        envelopeId: envelope.externalEnvelopeId,
        party: 'COMPANY',
        status: 'SIGNED',
      },
    });
    expect(badWebhook.statusCode).toBe(401);

    // Echoing the raw secret instead of an HMAC is rejected.
    const rawSecretHook = await harness.app.inject({
      method: 'POST',
      url: '/api/webhooks/signatures/CLICKSIGN',
      headers: { 'x-webhook-signature': WEBHOOK_SECRET },
      payload: { envelopeId: envelope.externalEnvelopeId, party: 'COMPANY', status: 'SIGNED' },
    });
    expect(rawSecretHook.statusCode).toBe(401);

    // A validly signed webhook on another provider's route is rejected.
    const wrongProviderPayload = {
      envelopeId: envelope.externalEnvelopeId,
      party: 'COMPANY',
      status: 'SIGNED',
    };
    const wrongProviderHook = await harness.app.inject({
      method: 'POST',
      url: '/api/webhooks/signatures/DOCUSIGN',
      headers: { 'x-webhook-signature': `sha256=${signWebhook(wrongProviderPayload)}` },
      payload: wrongProviderPayload,
    });
    expect(wrongProviderHook.statusCode).toBe(404);

    // Company signs via external provider webhook.
    const companyPayload = {
      envelopeId: envelope.externalEnvelopeId,
      party: 'COMPANY',
      status: 'SIGNED',
      signerName: 'Representante Clicksign',
      signerDocument: '11.222.333/0001-81',
      externalSignatureId: 'cs-sig-1',
    };
    const companyHook = await harness.app.inject({
      method: 'POST',
      url: '/api/webhooks/signatures/CLICKSIGN',
      headers: { 'x-webhook-signature': `sha256=${signWebhook(companyPayload)}` },
      payload: companyPayload,
    });
    expect(companyHook.statusCode).toBe(200);

    // Consumer signs via external provider webhook -> agreement becomes EFFECTIVE.
    const consumerPayload = {
      envelopeId: envelope.externalEnvelopeId,
      party: 'CONSUMER',
      status: 'SIGNED',
      signerName: 'Maria Consumidora',
      signerDocument: '123.456.789-01',
      externalSignatureId: 'cs-sig-2',
    };
    const consumerHook = await harness.app.inject({
      method: 'POST',
      url: '/api/webhooks/signatures/CLICKSIGN',
      headers: { 'x-webhook-signature': `sha256=${signWebhook(consumerPayload)}` },
      payload: consumerPayload,
    });
    expect(consumerHook.statusCode).toBe(200);

    const listed = (await consumer.get(`/api/tickets/${ticketId}/agreements`)).json<
      AgreementResponse[]
    >();
    expect(listed[0]).toMatchObject({
      status: 'EFFECTIVE',
      externalStatus: 'SIGNED',
      signatureProvider: 'CLICKSIGN',
    });
    expect(listed[0]!.acceptances[0]!.signature).toMatchObject({
      signerName: 'Representante Clicksign',
      signerIdentifier: '**.222.333/****-**',
      provider: 'CLICKSIGN',
      externalSignatureId: 'cs-sig-1',
    });
    expect(listed[0]!.acceptances[1]!.signature).toMatchObject({
      signerName: 'Maria Consumidora',
      signerIdentifier: '***.456.789-**',
      provider: 'CLICKSIGN',
      externalSignatureId: 'cs-sig-2',
    });

    // The signed agreement resolved the chamado (no mediation, so as a negotiation) and opened
    // the survey; the system is the actor, since the provider's webhook did it.
    expect(
      TicketResponse.parse((await consumer.get(`/api/tickets/${ticketId}`)).json()),
    ).toMatchObject({
      status: 'RESOLVED',
      resolution: 'Estorno integral de R$ 250,00 em até 5 dias úteis.',
      resolutionPath: 'NEGOTIATION',
    });
    const andamento = TicketEventList.parse(
      (await consumer.get(`/api/tickets/${ticketId}/events`)).json(),
    );
    expect(andamento.slice(-2).map((e) => [e.kind, e.actor.kind])).toStrictEqual([
      ['RESULT_FORMALISED', 'SYSTEM'],
      ['RESOLVED', 'SYSTEM'],
    ]);
    expect(
      SatisfactionResponse.parse(
        (await consumer.get(`/api/tickets/${ticketId}/satisfaction`)).json(),
      ).status,
    ).toBe('PENDING');
  });
});
