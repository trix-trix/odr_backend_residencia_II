import { randomUUID } from 'node:crypto';

import {
  ConversationList,
  MessagePage,
  MessageResponse,
  NotificationPage,
  SubmitTicketResponse,
  TicketEventList,
  TicketResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { message, ticket } from '../src/db/schema';
import { signInConsumer, signInEmployee } from './support/admin';
import {
  insertCategory,
  insertEmployee,
  insertEmployeeWithRole,
  insertRole,
  insertSector,
} from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

describe('conversations and messages', () => {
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

  /** A filed chamado assigned to a mediator, its consumer, and an administrator. */
  async function world() {
    const companyId = harness.company.id;
    const sector = await insertSector(harness.db, companyId, 'Atendimento');
    const selected = await insertCategory(harness.db, companyId, 'Cobrança');
    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Cobrança em dobro',
    });
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
    const mediatorRow = await insertEmployee(harness.db, {
      companyId,
      cpf: '30000000001',
      code: 'MEDIATOR',
      sectorId: sector.id,
      name: 'Mediadora Ana',
    });
    const adminRow = await insertEmployee(harness.db, {
      companyId,
      cpf: '30000000002',
      code: 'ADMIN',
    });
    const admin = await signInEmployee(harness, adminRow.id);
    const assigned = await admin.post(`/api/tickets/${ticketId}/assign`, {
      assigneeId: mediatorRow.id,
    });
    expect(assigned.statusCode).toBe(200);
    const mediator = await signInEmployee(harness, mediatorRow.id);
    const conversations = ConversationList.parse(
      (await consumer.get(`/api/tickets/${ticketId}/conversations`)).json(),
    );
    const conversationId = conversations[0]?.id ?? '';
    return { ticketId, consumer, mediator, mediatorRow, admin, conversationId };
  }

  const send = (from: Browser, conversationId: string, content: string, key?: string) =>
    from.send(
      {
        method: 'POST',
        url: `/api/conversations/${conversationId}/messages`,
        payload: { content },
        headers: key ? { 'idempotency-key': key } : {},
      },
      true,
    );

  it('opens one attendance conversation the first time anyone looks', async () => {
    const w = await world();
    const again = ConversationList.parse(
      (await w.mediator.get(`/api/tickets/${w.ticketId}/conversations`)).json(),
    );
    expect(again).toHaveLength(1);
    expect(again[0]).toMatchObject({ id: w.conversationId, type: 'ATTENDANCE', closedAt: null });
  });

  it('carries a two-sided exchange and tells each side about the other', async () => {
    const w = await world();
    const reply = await send(w.mediator, w.conversationId, 'Olá, vamos verificar a cobrança.');
    expect(reply.statusCode).toBe(201);
    expect(MessageResponse.parse(reply.json()).author).toMatchObject({
      kind: 'EMPLOYEE',
      name: 'Mediadora Ana',
    });
    expect((await send(w.consumer, w.conversationId, 'Obrigado!')).statusCode).toBe(201);

    const page = MessagePage.parse(
      (await w.consumer.get(`/api/conversations/${w.conversationId}/messages`)).json(),
    );
    expect(page.data.map((m) => m.content)).toEqual([
      'Obrigado!',
      'Olá, vamos verificar a cobrança.',
    ]);
    expect(page.nextCursor).toBeNull();

    const consumerNotices = NotificationPage.parse(
      (await w.consumer.get('/api/notifications')).json(),
    );
    expect(consumerNotices.data.map((n) => n.type)).toContain('NEW_MESSAGE');
    const staffNotices = NotificationPage.parse(
      (await w.mediator.get('/api/notifications')).json(),
    );
    // Newest first: the consumer's message, then the earlier notice that the chamado was assigned.
    expect(staffNotices.data.map((n) => n.type)).toEqual(['NEW_MESSAGE', 'STATUS_CHANGED']);

    const events = TicketEventList.parse(
      (await w.consumer.get(`/api/tickets/${w.ticketId}/events`)).json(),
    );
    // A staff reply is progress on the case; the consumer's own message is not an event.
    expect(events.filter((e) => e.kind === 'REPLIED')).toHaveLength(1);
  });

  it('pages newest first, with the cursor reaching older messages', async () => {
    const w = await world();
    for (const content of ['um', 'dois', 'três']) {
      expect((await send(w.consumer, w.conversationId, content)).statusCode).toBe(201);
    }
    const url = `/api/conversations/${w.conversationId}/messages`;
    const first = MessagePage.parse((await w.consumer.get(`${url}?pageSize=2`)).json());
    expect(first.data.map((m) => m.content)).toEqual(['três', 'dois']);
    expect(first.nextCursor).not.toBeNull();
    const second = MessagePage.parse(
      (await w.consumer.get(`${url}?pageSize=2&cursor=${first.nextCursor ?? ''}`)).json(),
    );
    expect(second.data.map((m) => m.content)).toEqual(['um']);
    expect(second.nextCursor).toBeNull();
    expect((await w.consumer.get(`${url}?cursor=bm9wZQ`)).statusCode).toBe(400);
  });

  it('replays a retried send instead of posting it twice', async () => {
    const w = await world();
    const key = randomUUID();
    const first = await send(w.consumer, w.conversationId, 'Uma vez só', key);
    const retry = await send(w.consumer, w.conversationId, 'Uma vez só', key);
    expect(first.statusCode).toBe(201);
    expect(retry.statusCode).toBe(200);
    expect(MessageResponse.parse(retry.json()).id).toBe(MessageResponse.parse(first.json()).id);
    const rows = await harness.db
      .select()
      .from(message)
      .where(eq(message.conversationId, w.conversationId));
    expect(rows).toHaveLength(1);
  });

  it('lets only the consumer, the assignee and a supervisor post', async () => {
    const w = await world();
    const reader = await insertRole(harness.db, {
      companyId: harness.company.id,
      name: 'Leitor',
      permissions: ['TICKET_VIEW_ALL', 'TICKET_RESPOND'],
      scope: 'INSTALLATION',
    });
    const readerRow = await insertEmployeeWithRole(harness.db, {
      companyId: harness.company.id,
      cpf: '30000000003',
      roleId: reader.id,
    });
    const onlooker = await signInEmployee(harness, readerRow.id);
    expect((await send(onlooker, w.conversationId, 'Posso?')).statusCode).toBe(403);
    expect((await send(w.admin, w.conversationId, 'Supervisão')).statusCode).toBe(201);

    const stranger = await signInConsumer(harness);
    expect((await send(stranger, w.conversationId, 'Oi')).statusCode).toBe(404);
    expect((await stranger.get(`/api/conversations/${w.conversationId}/messages`)).statusCode).toBe(
      404,
    );
    expect((await stranger.get(`/api/tickets/${w.ticketId}/conversations`)).statusCode).toBe(404);
  });

  it('refuses messages on a closed chamado', async () => {
    const w = await world();
    await harness.db
      .update(ticket)
      .set({ status: 'CLOSED', resolvedAt: new Date(), closedAt: new Date() })
      .where(eq(ticket.id, w.ticketId));
    expect((await send(w.consumer, w.conversationId, 'Ainda aí?')).statusCode).toBe(409);
  });

  it('asks for files to be attached after the message is sent', async () => {
    const w = await world();
    const response = await w.consumer.post(`/api/conversations/${w.conversationId}/messages`, {
      content: 'Com anexo',
      attachmentIds: [randomUUID()],
    });
    expect(response.statusCode).toBe(400);
  });

  it('records ticket.firstRespondedAt on the first staff reply without overwriting it later', async () => {
    const w = await world();

    // Consumer message does not set firstRespondedAt
    expect((await send(w.consumer, w.conversationId, 'Aguardando resposta')).statusCode).toBe(201);
    const before = TicketResponse.parse((await w.admin.get(`/api/tickets/${w.ticketId}`)).json());
    expect(before.firstRespondedAt).toBeNull();
    expect(before.slaStatus).toBe('ON_TRACK');

    // First staff reply sets firstRespondedAt and moves slaStatus to MET
    expect((await send(w.mediator, w.conversationId, 'Primeira resposta')).statusCode).toBe(201);
    const afterFirst = TicketResponse.parse(
      (await w.admin.get(`/api/tickets/${w.ticketId}`)).json(),
    );
    expect(afterFirst.firstRespondedAt).not.toBeNull();
    expect(afterFirst.slaStatus).toBe('MET');

    // Subsequent staff reply preserves the original firstRespondedAt
    expect((await send(w.mediator, w.conversationId, 'Segunda resposta')).statusCode).toBe(201);
    const afterSecond = TicketResponse.parse(
      (await w.admin.get(`/api/tickets/${w.ticketId}`)).json(),
    );
    expect(afterSecond.firstRespondedAt).toBe(afterFirst.firstRespondedAt);
  });
});
