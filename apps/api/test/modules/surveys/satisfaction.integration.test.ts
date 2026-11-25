import { SatisfactionResponse, SubmitTicketResponse } from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from '../../support/admin';
import { insertCategory, insertEmployee, insertSector } from '../../support/fixtures';
import { type Browser, type Harness, startHarness } from '../../support/harness';

describe('satisfaction survey', () => {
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

  async function filed() {
    const category = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '40000000001',
      code: 'ADMIN',
      sectorId: null,
    });
    const consumer = await signInConsumer(harness);
    const created = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Cobrança em dobro',
    });
    expect(created.statusCode).toBe(201);
    const ticketId = SubmitTicketResponse.parse(created.json()).ticket.id;
    return { ticketId, consumer, adminBrowser: await signInEmployee(harness, admin.id) };
  }

  /** Files a chamado and drives it to RESOLVED, which opens the survey. */
  async function resolved() {
    const world = await filed();
    const { ticketId, adminBrowser } = world;
    expect(
      (await adminBrowser.post(`/api/tickets/${ticketId}/assign`, { assigneeId: adminBrowser.id }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await adminBrowser.post(`/api/tickets/${ticketId}/resolve`, {
          resolutionPath: 'NEGOTIATION',
          resolution: 'Estornado.',
        })
      ).statusCode,
    ).toBe(200);
    return world;
  }

  const getSurvey = (browser: Browser, ticketId: string) =>
    browser.get(`/api/tickets/${ticketId}/satisfaction`);
  const submit = (browser: Browser, ticketId: string, payload: object) =>
    browser.post(`/api/tickets/${ticketId}/satisfaction`, payload);

  it('opens a PENDING survey when the chamado is resolved', async () => {
    const { ticketId, consumer } = await resolved();
    const response = await getSurvey(consumer, ticketId);
    expect(response.statusCode).toBe(200);
    expect(SatisfactionResponse.parse(response.json())).toMatchObject({
      ticketId,
      status: 'PENDING',
      score: null,
      answeredAt: null,
    });
  });

  it('lets the consumer answer once, then refuses a second answer', async () => {
    const { ticketId, consumer } = await resolved();
    const answered = await submit(consumer, ticketId, { score: 5, comment: 'Ótimo atendimento' });
    expect(answered.statusCode).toBe(200);
    expect(SatisfactionResponse.parse(answered.json())).toMatchObject({
      status: 'ANSWERED',
      score: 5,
      comment: 'Ótimo atendimento',
    });

    const again = await submit(consumer, ticketId, { score: 1 });
    expect(again.statusCode).toBe(409);
  });

  it('rejects an out-of-range score', async () => {
    const { ticketId, consumer } = await resolved();
    expect((await submit(consumer, ticketId, { score: 6 })).statusCode).toBe(400);
    expect((await submit(consumer, ticketId, { score: 0 })).statusCode).toBe(400);
  });

  it('has no survey before the chamado is resolved', async () => {
    const { ticketId, consumer } = await filed();
    expect((await getSurvey(consumer, ticketId)).statusCode).toBe(404);
    // The survey only opens at resolution.
    expect((await submit(consumer, ticketId, { score: 4 })).statusCode).toBe(409);
  });

  it('hides the survey from another consumer', async () => {
    const { ticketId } = await resolved();
    const stranger = await signInConsumer(harness);
    expect((await getSurvey(stranger, ticketId)).statusCode).toBe(404);
    expect((await submit(stranger, ticketId, { score: 5 })).statusCode).toBe(404);
  });

  it('lets staff read the survey but not answer it', async () => {
    const { ticketId, adminBrowser } = await resolved();
    expect((await getSurvey(adminBrowser, ticketId)).statusCode).toBe(200);
    expect((await submit(adminBrowser, ticketId, { score: 5 })).statusCode).toBe(403);
  });

  it('denies a mediator without SURVEY_RESPOND at the access hook', async () => {
    const { ticketId } = await resolved();
    const sector = await insertSector(harness.db, harness.company.id, 'Atendimento');
    const mediator = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '40000000002',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const browser = await signInEmployee(harness, mediator.id);
    expect((await submit(browser, ticketId, { score: 5 })).statusCode).toBe(403);
  });

  it('does not block closing the chamado when the survey is unanswered', async () => {
    const { ticketId, adminBrowser } = await resolved();
    const closed = await adminBrowser.post(`/api/tickets/${ticketId}/close`, {});
    expect(closed.statusCode).toBe(200);
  });
});
