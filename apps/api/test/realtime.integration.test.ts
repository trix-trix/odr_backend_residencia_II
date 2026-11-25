import { ConversationList, MessageResponse, SubmitTicketResponse } from '@residencia/contracts';
import type { RawData, WebSocket } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { employee } from '../src/db/schema';
import { eq } from 'drizzle-orm';
import { signInConsumer, signInEmployee, validCpf } from './support/admin';
import { insertCategory, insertCompany, insertEmployee, insertSector } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

function frames() {
  const pending: Record<string, unknown>[] = [];
  const waiters = new Map<string, ((frame: Record<string, unknown>) => void)[]>();
  return {
    push(payload: RawData) {
      const raw = Array.isArray(payload)
        ? Buffer.concat(payload)
        : Buffer.isBuffer(payload)
          ? payload
          : Buffer.from(payload);
      const frame = JSON.parse(raw.toString()) as Record<string, unknown>;
      const waiter = waiters.get(String(frame.type))?.shift();
      if (waiter) waiter(frame);
      else pending.push(frame);
    },
    next(type: string) {
      const index = pending.findIndex((frame) => frame.type === type);
      if (index >= 0) return Promise.resolve(pending.splice(index, 1)[0]!);
      return new Promise<Record<string, unknown>>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timed out waiting for ${type}`)), 3000);
        const resolveFrame = (frame: Record<string, unknown>) => {
          clearTimeout(timeout);
          resolve(frame);
        };
        waiters.set(type, [...(waiters.get(type) ?? []), resolveFrame]);
      });
    },
    get count() {
      return pending.length;
    },
  };
}

function connect(harness: Harness, browser: Browser | null, path: string) {
  const stream = frames();
  const headers = browser?.cookie
    ? { cookie: `SESSION=${encodeURIComponent(browser.cookie)}` }
    : {};
  return harness.app
    .injectWS(
      path,
      { headers },
      { onInit: (socket) => socket.on('message', (payload) => stream.push(payload)) },
    )
    .then((socket) => ({ socket, stream, next: (type: string) => stream.next(type) }));
}

function waitForClose(socket: WebSocket) {
  return new Promise<{ code: number; reason: string }>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for socket close')), 3000);
    socket.once('close', (code, reason) => {
      clearTimeout(timeout);
      resolve({ code, reason: reason.toString() });
    });
  });
}

async function seedTicketWithConversation(harness: Harness) {
  const companyId = harness.company.id;
  const consumer = await signInConsumer(harness);
  const category = await insertCategory(harness.db, companyId, 'Cobrança');
  const filed = await consumer.post('/api/tickets', {
    type: 'RECLAMACAO',
    categoryId: category.id,
    problem: 'Cobrança em dobro',
  });
  const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
  const sector = await insertSector(harness.db, companyId, 'Atendimento');
  const mediator = await insertEmployee(harness.db, {
    companyId,
    cpf: validCpf('300000001'),
    code: 'MEDIATOR',
    sectorId: sector.id,
  });
  const secondMediator = await insertEmployee(harness.db, {
    companyId,
    cpf: validCpf('300000003'),
    code: 'MEDIATOR',
    sectorId: sector.id,
  });
  const adminRow = await insertEmployee(harness.db, {
    companyId,
    cpf: validCpf('300000002'),
    code: 'ADMIN',
  });
  const admin = await signInEmployee(harness, adminRow.id);
  expect(
    (await admin.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediator.id })).statusCode,
  ).toBe(200);
  const staff = await signInEmployee(harness, mediator.id);
  const conversations = ConversationList.parse(
    (await consumer.get(`/api/tickets/${ticketId}/conversations`)).json(),
  );
  const conversationId = conversations[0]!.id;
  return {
    consumer,
    admin,
    staff,
    mediator,
    secondMediator,
    ticketId,
    conversationId,
    sector,
  };
}

describe('realtime WebSockets', () => {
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

  it('publishes committed messages and notifications and keeps other listeners subscribed', async () => {
    const { consumer, staff, ticketId, conversationId } = await seedTicketWithConversation(harness);

    const url = `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`;
    const consumerConnection = await connect(harness, consumer, url);
    const staffConnection = await connect(harness, staff, url);
    const consumerSocket = consumerConnection.socket;
    const staffSocket = staffConnection.socket;
    await Promise.all([consumerConnection.next('ready'), staffConnection.next('ready')]);

    const consumerNoticeConnection = await connect(
      harness,
      consumer,
      `/api/ws/notifications?company=${harness.company.slug}`,
    );
    const consumerNoticeSocket = consumerNoticeConnection.socket;
    await consumerNoticeConnection.next('ready');

    const firstMessage = consumerConnection.next('message.created');
    const firstStaffMessage = staffConnection.next('message.created');
    const firstNotification = consumerNoticeConnection.next('notification.created');
    const sent = await staff.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Estamos verificando o chamado.',
    });
    expect(sent.statusCode).toBe(201);
    expect(MessageResponse.parse(sent.json()).content).toBe('Estamos verificando o chamado.');
    expect((await firstMessage).ticketId).toBe(ticketId);
    expect((await firstStaffMessage).conversationId).toBe(conversationId);
    expect((await firstNotification).ticketId).toBe(ticketId);

    consumerSocket.close();
    await new Promise<void>((resolve) => consumerSocket.once('close', resolve));
    const secondMessage = staffConnection.next('message.created');
    const replied = await consumer.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Obrigado.',
    });
    expect(replied.statusCode).toBe(201);
    expect((await secondMessage).ticketId).toBe(ticketId);

    staffSocket.close();
    consumerNoticeSocket.close();
  });

  it('enforces company, auth, validation, and conversation access before upgrade', async () => {
    const { consumer, conversationId } = await seedTicketWithConversation(harness);
    const otherConsumer = await signInConsumer(harness);
    const otherCompany = await insertCompany(harness.db, 'other-company');
    const otherBrowser = new Browser(harness.app, otherCompany.slug);
    await otherBrowser.csrf();
    expect((await otherBrowser.post('/api/auth/anonymous')).statusCode).toBe(201);

    await expect(
      connect(harness, consumer, `/api/ws/conversations/${conversationId}`),
    ).rejects.toThrow('404');
    await expect(
      connect(harness, consumer, `/api/ws/conversations/${conversationId}?company=unknown-co`),
    ).rejects.toThrow('404');
    await expect(
      connect(harness, consumer, `/api/ws/conversations/${conversationId}?company=BAD!`),
    ).rejects.toThrow('404');

    await expect(
      connect(
        harness,
        null,
        `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
      ),
    ).rejects.toThrow('401');
    await expect(
      connect(harness, null, `/api/ws/notifications?company=${harness.company.slug}`),
    ).rejects.toThrow('401');
    await expect(
      connect(
        harness,
        otherBrowser,
        `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
      ),
    ).rejects.toThrow('401');
    await expect(
      connect(harness, otherBrowser, `/api/ws/notifications?company=${harness.company.slug}`),
    ).rejects.toThrow('401');

    await expect(
      connect(
        harness,
        otherConsumer,
        `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
      ),
    ).rejects.toThrow('404');

    await expect(
      connect(
        harness,
        consumer,
        `/api/ws/conversations/not-a-uuid?company=${harness.company.slug}`,
      ),
    ).rejects.toThrow('400');

    // Sending a session cookie issued for test-company under other-company fails as 401 and ends the session.
    await expect(
      connect(
        harness,
        consumer,
        `/api/ws/conversations/${conversationId}?company=${otherCompany.slug}`,
      ),
    ).rejects.toThrow('401');
  });

  it('keeps surviving concurrent subscriber active if another closes immediately', async () => {
    const { consumer, staff, conversationId } = await seedTicketWithConversation(harness);
    const url = `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`;

    const [first, second] = await Promise.all([
      connect(harness, consumer, url),
      connect(harness, staff, url),
    ]);
    first.socket.close();
    await second.next('ready');

    const incoming = second.next('message.created');
    const posted = await consumer.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Sobrevivente recebe esta mensagem.',
    });
    expect(posted.statusCode).toBe(201);
    expect((await incoming).message).toMatchObject({
      content: 'Sobrevivente recebe esta mensagem.',
    });

    second.socket.close();
  });

  it('isolates publishes across companies, ignores replays/errors, and enforces maxPayload', async () => {
    const { consumer, staff, secondMediator, conversationId } =
      await seedTicketWithConversation(harness);
    const otherCompany = await insertCompany(harness.db, 'tenant-b');
    const tenantBConsumer = new Browser(harness.app, otherCompany.slug);
    await tenantBConsumer.csrf();
    expect((await tenantBConsumer.post('/api/auth/anonymous')).statusCode).toBe(201);
    await tenantBConsumer.csrf();
    const tenantBCategory = await insertCategory(harness.db, otherCompany.id, 'Entrega');
    const tenantBTicket = SubmitTicketResponse.parse(
      (
        await tenantBConsumer.post('/api/tickets', {
          type: 'RECLAMACAO',
          categoryId: tenantBCategory.id,
          problem: 'Atraso',
        })
      ).json(),
    ).ticket;
    const tenantBConv = ConversationList.parse(
      (await tenantBConsumer.get(`/api/tickets/${tenantBTicket.id}/conversations`)).json(),
    )[0]!;

    const connA = await connect(
      harness,
      consumer,
      `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
    );
    await connA.next('ready');

    // Sending a message in tenant B must not leak to tenant A.
    const sentB = await tenantBConsumer.post(`/api/conversations/${tenantBConv.id}/messages`, {
      content: 'Mensagem privada do tenant B',
    });
    expect(sentB.statusCode).toBe(201);

    // Idempotent replay sends no duplicate event, and a rolled-back transaction sends nothing.
    const idempotencyKey = '00000000-0000-4000-8000-000000000001';
    const sent1 = await consumer.send(
      {
        method: 'POST',
        url: `/api/conversations/${conversationId}/messages`,
        headers: { 'idempotency-key': idempotencyKey },
        payload: { content: 'Primeira entrega' },
      },
      true,
    );
    expect(sent1.statusCode).toBe(201);
    const replay = await consumer.send(
      {
        method: 'POST',
        url: `/api/conversations/${conversationId}/messages`,
        headers: { 'idempotency-key': idempotencyKey },
        payload: { content: 'Primeira entrega' },
      },
      true,
    );
    expect(replay.statusCode).toBe(200);
    const outsider = await signInEmployee(harness, secondMediator.id);
    const denied = await outsider.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Não autorizada',
    });
    expect(denied.statusCode).toBe(404);
    const sent2 = await consumer.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Segunda entrega',
    });
    expect(sent2.statusCode).toBe(201);

    const firstEvent = await connA.next('message.created');
    const secondEvent = await connA.next('message.created');
    expect(firstEvent.message).toMatchObject({ content: 'Primeira entrega' });
    expect(secondEvent.message).toMatchObject({ content: 'Segunda entrega' });

    // HTTP write succeeds even when Redis publish fails.
    vi.spyOn(harness.app.topic, 'publish').mockRejectedValueOnce(new Error('redis down'));
    const tolerant = await staff.post(`/api/conversations/${conversationId}/messages`, {
      content: 'Persistida sem pub/sub',
    });
    expect(tolerant.statusCode).toBe(201);

    // Oversized client payload closes the socket per maxPayload: 1024.
    expect(harness.app.websocketServer.options.maxPayload).toBe(1024);
    const closedByPayload = waitForClose(connA.socket);
    connA.socket.send('x'.repeat(2048));
    expect((await closedByPayload).code).toBe(1009);
  });
});

describe('realtime session lifecycle, revocation, and shutdown', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness({}, { realtime: { heartbeatIntervalMs: 40 } });
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  it('closes sockets immediately on logout and revokes on expired session, disabled account, or reassigned ticket', async () => {
    const { consumer, admin, staff, mediator, secondMediator, ticketId, conversationId } =
      await seedTicketWithConversation(harness);

    // 1. Logout closes conversation and notification sockets immediately with 4401.
    const convConn = await connect(
      harness,
      consumer,
      `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
    );
    const noticeConn = await connect(
      harness,
      consumer,
      `/api/ws/notifications?company=${harness.company.slug}`,
    );
    await Promise.all([convConn.next('ready'), noticeConn.next('ready')]);
    const convClosed = waitForClose(convConn.socket);
    const noticeClosed = waitForClose(noticeConn.socket);
    expect((await consumer.post('/api/auth/logout')).statusCode).toBe(204);
    expect((await convClosed).code).toBe(4401);
    expect((await noticeClosed).code).toBe(4401);

    // 2. Reassigning the ticket away from the mediator closes their conversation socket with 1008.
    const mediatorConv = await connect(
      harness,
      staff,
      `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`,
    );
    await mediatorConv.next('ready');
    const reassignedClose = waitForClose(mediatorConv.socket);
    expect(
      (await admin.post(`/api/tickets/${ticketId}/assign`, { assigneeId: secondMediator.id }))
        .statusCode,
    ).toBe(200);
    expect((await reassignedClose).code).toBe(1008);

    // 3. Disabling the employee closes their open notification socket with 4401 on heartbeat.
    const mediatorNotice = await connect(
      harness,
      staff,
      `/api/ws/notifications?company=${harness.company.slug}`,
    );
    await mediatorNotice.next('ready');
    const disabledClose = waitForClose(mediatorNotice.socket);
    await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, mediator.id));
    expect((await disabledClose).code).toBe(4401);

    // 4. Deleting the Redis session (30-min timeout simulation) closes open sockets with 4401.
    const adminNotice = await connect(
      harness,
      admin,
      `/api/ws/notifications?company=${harness.company.slug}`,
    );
    await adminNotice.next('ready');
    const expiredClose = waitForClose(adminNotice.socket);
    await harness.redis.del(harness.sessionKey(admin.sessionId!));
    expect((await expiredClose).code).toBe(4401);
  });
});

describe('realtime server shutdown', () => {
  it('closes cleanly during server shutdown while sockets remain open', async () => {
    const temp = await startHarness({}, { realtime: { heartbeatIntervalMs: 30_000 } });
    let closed = false;
    try {
      const { consumer, conversationId } = await seedTicketWithConversation(temp);
      const openConn = await connect(
        temp,
        consumer,
        `/api/ws/conversations/${conversationId}?company=${temp.company.slug}`,
      );
      await openConn.next('ready');
      const socketClosed = waitForClose(openConn.socket);
      await temp.close();
      closed = true;
      expect([1005, 1006]).toContain((await socketClosed).code);
    } finally {
      if (!closed) await temp.close();
    }
  });
});
