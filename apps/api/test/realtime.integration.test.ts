import { ConversationList, MessageResponse, SubmitTicketResponse } from '@residencia/contracts';
import type { RawData } from 'ws';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertEmployee, insertSector } from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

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
  };
}

function connect(harness: Harness, browser: Browser, path: string) {
  const stream = frames();
  return harness.app
    .injectWS(
      path,
      { headers: { cookie: `SESSION=${encodeURIComponent(browser.cookie ?? '')}` } },
      { onInit: (socket) => socket.on('message', (payload) => stream.push(payload)) },
    )
    .then((socket) => ({ socket, next: (type: string) => stream.next(type) }));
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
      cpf: '30000000001',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const adminRow = await insertEmployee(harness.db, {
      companyId,
      cpf: '30000000002',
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
    const conversationId = conversations[0]?.id;
    expect(conversationId).toBeTruthy();

    const url = `/api/ws/conversations/${conversationId}?company=${harness.company.slug}`;
    const consumerConnection = await connect(harness, consumer, url);
    const staffConnection = await connect(harness, staff, url);
    const consumerSocket = consumerConnection.socket;
    const staffSocket = staffConnection.socket;
    const consumerReady = consumerConnection.next('ready');
    const staffReady = staffConnection.next('ready');
    await Promise.all([consumerReady, staffReady]);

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
});
