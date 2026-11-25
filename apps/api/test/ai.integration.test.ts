import {
  AiStatusResponse,
  ComplaintAssistResponse,
  SubmitTicketResponse,
  TicketAiReplyDraftResponse,
  TicketAiSummaryResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { AiClient } from '../src/ai';
import { mockAiClient } from '../src/ai/mock';
import { category, ticket } from '../src/db/schema';
import { signInConsumer, signInEmployee } from './support/admin';
import {
  insertCategory,
  insertCompany,
  insertConversation,
  insertEmployee,
  insertEmployeeWithRole,
  insertMessage,
  insertRole,
  insertSector,
} from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const RATE_LIMIT = 4;

describe('AI assistance with the mock provider', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness({ AI_PROVIDER: 'mock', AI_RATE_LIMIT: String(RATE_LIMIT) });
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  /** A chamado in service with mediator A in sector A, plus the categories a company offers. */
  async function world() {
    const { db } = harness;
    const companyId = harness.company.id;
    const sectorA = await insertSector(db, companyId, 'Atendimento');
    const sectorB = await insertSector(db, companyId, 'Financeiro');
    const billing = await insertCategory(db, companyId, 'Cobrança indevida');
    await insertCategory(db, companyId, 'Entrega');
    const retired = await insertCategory(db, companyId, 'Cobrança antiga');
    await db.update(category).set({ enabled: false }).where(eq(category.id, retired.id));

    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: billing.id,
      problem: 'Fui cobrado duas vezes pela mesma compra',
      details: 'Meu CPF é 123.456.789-09 e a fatura veio dobrada.',
      proposedSolution: 'Quero o estorno.',
    });
    expect(filed.statusCode).toBe(201);
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;

    const staff = async (code: 'MEDIATOR' | 'MANAGER', cpf: string, sectorId: string) => {
      const row = await insertEmployee(db, { companyId, cpf, code, sectorId });
      return { row, browser: await signInEmployee(harness, row.id) };
    };
    const mediatorA = await staff('MEDIATOR', '30000000001', sectorA.id);
    const mediatorB = await staff('MEDIATOR', '30000000002', sectorB.id);
    await db
      .update(ticket)
      .set({ sectorId: sectorA.id, assigneeId: mediatorA.row.id, status: 'IN_SERVICE' })
      .where(eq(ticket.id, ticketId));
    const conversation = await insertConversation(db, companyId, ticketId, 'ATTENDANCE');
    const [filedRow] = await db.select().from(ticket).where(eq(ticket.id, ticketId));
    await insertMessage(
      db,
      companyId,
      conversation.id,
      'CONSUMER',
      filedRow!.consumerId,
      'Alguma novidade?',
    );
    return { ticketId, billing, retired, consumer, mediatorA, mediatorB };
  }

  const summary = (browser: Browser, ticketId: string) =>
    browser.post(`/api/tickets/${ticketId}/ai/summary`);
  const draft = (browser: Browser, ticketId: string, tone = 'EMPATHETIC') =>
    browser.post(`/api/tickets/${ticketId}/ai/reply-draft`, { tone });

  it('reports the provider to any signed-in account, and to no one else', async () => {
    const consumer = await signInConsumer(harness);
    const status = await consumer.get('/api/ai/status');
    expect(status.statusCode).toBe(200);
    expect(AiStatusResponse.parse(status.json())).toStrictEqual({
      enabled: true,
      provider: 'mock',
    });
    expect((await harness.browser().get('/api/ai/status')).statusCode).toBe(401);
  });

  it('assists a consumer with an enabled category, type, polish and moderation', async () => {
    const w = await world();
    const response = await w.consumer.post('/api/ai/complaint-assist', {
      problem: '  fui cobrado em dobro na fatura!!! cobrança indevida  ',
      request: 'quero o estorno',
    });
    expect(response.statusCode).toBe(200);
    const result = ComplaintAssistResponse.parse(response.json());
    expect(result).toMatchObject({
      improvedProblem: 'Fui cobrado em dobro na fatura! Cobrança indevida.',
      improvedRequest: 'Quero o estorno.',
      suggestedCategoryId: w.billing.id,
      suggestedCategoryName: 'Cobrança indevida',
      suggestedTicketType: 'RECLAMACAO',
      moderation: { status: 'NONE', warnings: [] },
    });

    const blocked = ComplaintAssistResponse.parse(
      (
        await w.consumer.post('/api/ai/complaint-assist', {
          problem: 'Se não devolverem vou te matar',
        })
      ).json(),
    );
    expect(blocked.moderation.status).toBe('BLOCKED');
    expect(blocked.moderation.warnings.length).toBeGreaterThan(0);
    expect(blocked.improvedRequest).toBeNull();
  });

  it('never suggests a disabled category', async () => {
    const w = await world();
    const result = ComplaintAssistResponse.parse(
      (await w.consumer.post('/api/ai/complaint-assist', { problem: 'Cobrança antiga' })).json(),
    );
    expect(result.suggestedCategoryId).not.toBe(w.retired.id);
  });

  it('validates the request and keeps the assistant to accounts that file chamados', async () => {
    const w = await world();
    const empty = await w.consumer.post('/api/ai/complaint-assist', { problem: '   ' });
    expect(empty.statusCode).toBe(400);
    const long = await w.consumer.post('/api/ai/complaint-assist', { problem: 'a'.repeat(256) });
    expect(long.statusCode).toBe(400);
    const staff = await w.mediatorA.browser.post('/api/ai/complaint-assist', { problem: 'x' });
    expect(staff.statusCode).toBe(403);
  });

  it('summarises a readable chamado for staff', async () => {
    const w = await world();
    const response = await summary(w.mediatorA.browser, w.ticketId);
    expect(response.statusCode).toBe(200);
    const result = TicketAiSummaryResponse.parse(response.json());
    expect(result.summary).toContain('Cobrança indevida');
    expect(result.suggestedNextStep).toBe('Responder à última mensagem do consumidor.');
    // The consumer's name, CPF and tracking code are not part of what a model sees.
    expect(JSON.stringify(result)).not.toContain('123.456.789-09');
  });

  it('drafts a reply in the chosen tone for the staff working the case', async () => {
    const w = await world();
    const response = await draft(w.mediatorA.browser, w.ticketId, 'FORMAL');
    expect(response.statusCode).toBe(200);
    const result = TicketAiReplyDraftResponse.parse(response.json());
    expect(result.draft).toMatch(/^Prezado\(a\) consumidor\(a\)/);
    expect(result.draft).toContain('Sobre a sua última pergunta');
    // Drafting sends nothing.
    const events = await w.mediatorA.browser.get(`/api/tickets/${w.ticketId}/events`);
    expect(events.json<{ kind: string }[]>().map((event) => event.kind)).not.toContain('REPLIED');

    expect((await draft(w.mediatorA.browser, w.ticketId, 'RUDE')).statusCode).toBe(400);
  });

  it('refuses consumers with 403, and answers 404 for chamados staff cannot read', async () => {
    const w = await world();
    expect((await summary(w.consumer, w.ticketId)).statusCode).toBe(403);
    expect((await draft(w.consumer, w.ticketId)).statusCode).toBe(403);
    expect((await summary(w.mediatorB.browser, w.ticketId)).statusCode).toBe(404);
    expect((await draft(w.mediatorB.browser, w.ticketId)).statusCode).toBe(404);
    const missing = '9d1f4a6e-2b3c-4d5e-8f70-1a2b3c4d5e6f';
    expect((await summary(w.mediatorA.browser, missing)).statusCode).toBe(404);
  });

  it('lets a reader summarise but only someone who may reply draft', async () => {
    const w = await world();
    const auditorRole = await insertRole(harness.db, {
      companyId: harness.company.id,
      name: 'Auditor',
      permissions: ['TICKET_VIEW_ALL'],
      scope: 'INSTALLATION',
    });
    const auditor = await insertEmployeeWithRole(harness.db, {
      companyId: harness.company.id,
      cpf: '30000000009',
      roleId: auditorRole.id,
    });
    const browser = await signInEmployee(harness, auditor.id);
    expect((await summary(browser, w.ticketId)).statusCode).toBe(200);
    expect((await draft(browser, w.ticketId)).statusCode).toBe(403);

    await harness.db
      .update(ticket)
      .set({ status: 'CLOSED', closedAt: new Date() })
      .where(eq(ticket.id, w.ticketId));
    expect((await draft(w.mediatorA.browser, w.ticketId)).statusCode).toBe(409);
  });

  it('keeps every company to its own chamados and categories', async () => {
    const w = await world();
    const other = await insertCompany(harness.db, 'other-company');
    await insertCategory(harness.db, other.id, 'Cobrança indevida');
    const admin = await insertEmployee(harness.db, {
      companyId: other.id,
      cpf: '30000000010',
      code: 'ADMIN',
    });
    const outsider = new Browser(harness.app, 'other-company');
    expect((await outsider.get(`/__test/sign-in/employee/${admin.id}`)).statusCode).toBe(204);
    await outsider.csrf();
    // An administrator of another company reads everything there, and nothing here.
    expect((await summary(outsider, w.ticketId)).statusCode).toBe(404);
    expect((await draft(outsider, w.ticketId)).statusCode).toBe(404);

    // This company's session under the other company's header is no session at all.
    w.mediatorA.browser.company = 'other-company';
    expect((await summary(w.mediatorA.browser, w.ticketId)).statusCode).toBe(401);
    w.mediatorA.browser.company = harness.company.slug;

    const foreigner = new Browser(harness.app, 'other-company');
    await foreigner.csrf();
    expect((await foreigner.post('/api/auth/anonymous')).statusCode).toBe(201);
    await foreigner.csrf();
    const result = ComplaintAssistResponse.parse(
      (await foreigner.post('/api/ai/complaint-assist', { problem: 'Cobrança indevida' })).json(),
    );
    expect(result.suggestedCategoryId).not.toBe(w.billing.id);
    expect(result.suggestedCategoryName).toBe('Cobrança indevida');
  });

  it('requires a CSRF token on every AI request', async () => {
    const w = await world();
    const consumer = await w.consumer.post('/api/ai/complaint-assist', { problem: 'x' }, false);
    expect(consumer.statusCode).toBe(403);
    expect(
      (await w.mediatorA.browser.post(`/api/tickets/${w.ticketId}/ai/summary`, undefined, false))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await w.mediatorA.browser.post(
          `/api/tickets/${w.ticketId}/ai/reply-draft`,
          { tone: 'FORMAL' },
          false,
        )
      ).statusCode,
    ).toBe(403);
  });

  it('limits each account, across every AI endpoint', async () => {
    const w = await world();
    for (let call = 0; call < RATE_LIMIT - 1; call++) {
      expect((await summary(w.mediatorA.browser, w.ticketId)).statusCode).toBe(200);
    }
    expect((await draft(w.mediatorA.browser, w.ticketId)).statusCode).toBe(200);
    expect((await draft(w.mediatorA.browser, w.ticketId)).statusCode).toBe(429);
    expect((await summary(w.mediatorA.browser, w.ticketId)).statusCode).toBe(429);
    // Another account has its own allowance.
    expect(
      (await w.consumer.post('/api/ai/complaint-assist', { problem: 'Cobrança' })).statusCode,
    ).toBe(200);
  });
});

const failing: AiClient = {
  ...mockAiClient(),
  provider: 'gemini',
  complaintAssist: () => Promise.reject(new TypeError('fetch failed')),
  summarize: () => Promise.reject(new Error('upstream')),
};

describe.each([
  { name: 'disabled', ai: undefined, enabled: false },
  { name: 'failing', ai: failing, enabled: true },
])('AI assistance when the provider is $name', ({ ai, enabled }) => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness({}, { ai });
  });
  afterAll(async () => {
    await harness.close();
  });

  it('answers 503 and leaves manual work untouched', async () => {
    await harness.reset();
    const selected = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const consumer = await signInConsumer(harness);
    expect(AiStatusResponse.parse((await consumer.get('/api/ai/status')).json()).enabled).toBe(
      enabled,
    );
    const assist = await consumer.post('/api/ai/complaint-assist', { problem: 'Cobrança' });
    expect(assist.statusCode).toBe(503);
    expect(assist.json()).toStrictEqual({
      message: 'AI assistance is unavailable',
      fieldErrors: {},
    });

    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Cobrança em dobro',
    });
    expect(filed.statusCode).toBe(201);
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
    const admin = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '30000000020',
      code: 'ADMIN',
    });
    const staff = await signInEmployee(harness, admin.id);
    expect((await staff.post(`/api/tickets/${ticketId}/ai/summary`)).statusCode).toBe(503);
  });
});
