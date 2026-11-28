import {
  NotificationPage,
  SubmitTicketResponse,
  TicketEventList,
  TicketResponse,
} from '@residencia/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ticket } from '../src/db/schema';
import { requestMeetingAConcurrentEdit, signInConsumer, signInEmployee } from './support/admin';
import {
  insertCategory,
  insertEmployee,
  insertEmployeeWithRole,
  insertRole,
  insertSector,
} from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

describe('staff ticket actions', () => {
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

  /** A consumer's filed chamado, two sectors and staff of every seeded cargo. */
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
    return {
      ticketId,
      consumer,
      sectorA,
      sectorB,
      mediatorA: await staff('MEDIATOR', '20000000001', sectorA.id),
      mediatorB: await staff('MEDIATOR', '20000000002', sectorB.id),
      managerA: await staff('MANAGER', '20000000003', sectorA.id),
      admin: await staff('ADMIN', '20000000004', null),
    };
  }

  const act = (browser: Browser, ticketId: string, action: string, payload: object) =>
    browser.post(`/api/tickets/${ticketId}/${action}`, payload);

  it('takes a chamado from submission to closure, telling the consumer at each status', async () => {
    const w = await world();

    const routed = await act(w.admin.browser, w.ticketId, 'route', { sectorId: w.sectorA.id });
    expect(routed.statusCode).toBe(200);
    expect(TicketResponse.parse(routed.json())).toMatchObject({
      status: 'ROUTED',
      sectorName: 'Atendimento',
    });

    // Not assigned and without TICKET_VIEW_ALL, a mediator cannot see the chamado to take it.
    const unseen = await act(w.mediatorA.browser, w.ticketId, 'assign', {
      assigneeId: w.mediatorA.row.id,
    });
    expect(unseen.statusCode).toBe(404);

    const assigned = await act(w.managerA.browser, w.ticketId, 'assign', {
      assigneeId: w.mediatorA.row.id,
    });
    expect(assigned.statusCode).toBe(200);
    expect(TicketResponse.parse(assigned.json())).toMatchObject({
      status: 'IN_SERVICE',
      assignee: { id: w.mediatorA.row.id },
    });

    const prioritised = await act(w.mediatorA.browser, w.ticketId, 'priority', {
      priority: 'HIGH',
    });
    expect(TicketResponse.parse(prioritised.json()).priority).toBe('HIGH');

    const resolved = await act(w.mediatorA.browser, w.ticketId, 'resolve', {
      resolutionPath: 'NEGOTIATION',
      resolution: 'Estornamos a cobrança duplicada.',
    });
    expect(resolved.statusCode).toBe(200);
    expect(TicketResponse.parse(resolved.json())).toMatchObject({
      status: 'RESOLVED',
      resolution: 'Estornamos a cobrança duplicada.',
    });

    const closed = await act(w.mediatorA.browser, w.ticketId, 'close', {});
    expect(closed.statusCode).toBe(200);
    expect(TicketResponse.parse(closed.json()).status).toBe('CLOSED');

    const events = TicketEventList.parse(
      (await w.consumer.get(`/api/tickets/${w.ticketId}/events`)).json(),
    );
    expect(events.map((event) => event.kind)).toEqual([
      'SUBMITTED',
      'ROUTED',
      'ASSIGNED',
      'PRIORITISED',
      'RESOLVED',
      'CLOSED',
    ]);
    const notices = NotificationPage.parse((await w.consumer.get('/api/notifications')).json());
    // Received, routed, in service, resolved, closed: priority is not a status change.
    expect(notices.pagination.total).toBe(5);
  });

  it('lets an employee who can see a chamado take it', async () => {
    const w = await world();
    const taken = await act(w.admin.browser, w.ticketId, 'assign', { assigneeId: w.admin.row.id });
    expect(taken.statusCode).toBe(200);
    expect(TicketResponse.parse(taken.json()).status).toBe('IN_SERVICE');
  });

  it('refuses steps out of order and anything on a closed chamado', async () => {
    const w = await world();
    const early = await act(w.admin.browser, w.ticketId, 'resolve', {
      resolutionPath: 'OTHER',
      resolution: 'Cedo demais',
    });
    expect(early.statusCode).toBe(409);
    expect((await act(w.admin.browser, w.ticketId, 'close', {})).statusCode).toBe(409);

    await harness.db
      .update(ticket)
      .set({ status: 'CLOSED', resolvedAt: new Date(), closedAt: new Date() })
      .where(eq(ticket.id, w.ticketId));
    const late = await act(w.admin.browser, w.ticketId, 'priority', { priority: 'LOW' });
    expect(late.statusCode).toBe(409);
  });

  it('keeps resolving to the assigned employee or a supervisor', async () => {
    const w = await world();
    await act(w.admin.browser, w.ticketId, 'assign', { assigneeId: w.mediatorA.row.id });
    // Reads every chamado and responds, but does not hand out work: reading is not enough.
    const reader = await insertRole(harness.db, {
      companyId: harness.company.id,
      name: 'Leitor',
      permissions: ['TICKET_VIEW_ALL', 'TICKET_RESPOND', 'TICKET_CLOSE'],
      scope: 'INSTALLATION',
    });
    const readerRow = await insertEmployeeWithRole(harness.db, {
      companyId: harness.company.id,
      cpf: '20000000005',
      roleId: reader.id,
    });
    const readerBrowser = await signInEmployee(harness, readerRow.id);
    const stranger = await act(readerBrowser, w.ticketId, 'resolve', {
      resolutionPath: 'OTHER',
      resolution: 'Não é meu',
    });
    expect(stranger.statusCode).toBe(403);
    const supervisor = await act(w.admin.browser, w.ticketId, 'resolve', {
      resolutionPath: 'OTHER',
      resolution: 'Resolvido pela administração',
    });
    expect(supervisor.statusCode).toBe(200);
  });

  it('bounds who a sector manager may hand work to, and where a chamado may go', async () => {
    const w = await world();
    await act(w.admin.browser, w.ticketId, 'route', { sectorId: w.sectorA.id });
    const elsewhere = await act(w.managerA.browser, w.ticketId, 'assign', {
      assigneeId: w.mediatorB.row.id,
    });
    expect(elsewhere.statusCode).toBe(400);
    const nowhere = await act(w.admin.browser, w.ticketId, 'route', {
      sectorId: '00000000-0000-4000-8000-000000000000',
    });
    expect(nowhere.statusCode).toBe(400);
  });

  it('denies consumers and mediators the routing and handing-out verbs', async () => {
    const w = await world();
    expect(
      (await act(w.consumer, w.ticketId, 'route', { sectorId: w.sectorA.id })).statusCode,
    ).toBe(403);
    expect(
      (await act(w.consumer, w.ticketId, 'assign', { assigneeId: w.mediatorA.row.id })).statusCode,
    ).toBe(403);
    expect(
      (await act(w.mediatorA.browser, w.ticketId, 'route', { sectorId: w.sectorA.id })).statusCode,
    ).toBe(403);
  });

  it('answers 409 when the chamado changed after it was read', async () => {
    const w = await world();
    const response = await requestMeetingAConcurrentEdit(
      harness,
      (tx) =>
        tx
          .update(ticket)
          .set({ version: sql`${ticket.version} + 1` })
          .where(eq(ticket.id, w.ticketId)),
      () => act(w.admin.browser, w.ticketId, 'priority', { priority: 'HIGH' }),
    );
    expect(response.statusCode).toBe(409);
  });

  it('refuses assigning a DENUNCIA to staff whose role lacks DENUNCIATION_VIEW', async () => {
    const w = await world();
    const complianceCategory = await insertCategory(harness.db, harness.company.id, 'Compliance');
    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'DENUNCIA',
      categoryId: complianceCategory.id,
      problem: 'Irregularidade interna',
    });
    expect(filed.statusCode).toBe(201);
    const denunciationId = SubmitTicketResponse.parse(filed.json()).ticket.id;

    // Regular mediator lacks DENUNCIATION_VIEW -> 400 Bad Request.
    const refused = await act(w.admin.browser, denunciationId, 'assign', {
      assigneeId: w.mediatorA.row.id,
    });
    expect(refused.statusCode).toBe(400);

    // Compliance investigator holding DENUNCIATION_VIEW -> 200 OK.
    const complianceRole = await insertRole(harness.db, {
      companyId: harness.company.id,
      name: 'Compliance',
      permissions: ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND', 'DENUNCIATION_VIEW'],
      scope: 'SECTOR',
    });
    const investigator = await insertEmployeeWithRole(harness.db, {
      companyId: harness.company.id,
      cpf: '20000000009',
      roleId: complianceRole.id,
      sectorId: w.sectorA.id,
    });
    const assigned = await act(w.admin.browser, denunciationId, 'assign', {
      assigneeId: investigator.id,
    });
    expect(assigned.statusCode).toBe(200);
    expect(TicketResponse.parse(assigned.json()).assignee?.id).toBe(investigator.id);
  });
});
