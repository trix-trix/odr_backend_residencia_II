import { SubmitTicketResponse } from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { employee, notification, notificationOutbox } from '../../../src/db/schema';
import {
  NOTIFICATION_QUEUE,
  createNotificationWorker,
  pollOutbox,
} from '../../../src/modules/notifications/dispatch';
import { signInConsumer, signInEmployee } from '../../support/admin';
import { insertCategory, insertEmployee, insertSector } from '../../support/fixtures';
import { type Harness, startHarness } from '../../support/harness';

describe('notification outbox dispatch', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
    harness.mailer.fail = false;
    harness.mailer.sent.length = 0;
    await harness.app.queue.clear(NOTIFICATION_QUEUE);
    await harness.app.queue.clearDlq(NOTIFICATION_QUEUE);
  });
  afterAll(async () => {
    await harness.app.queue.clear(NOTIFICATION_QUEUE);
    await harness.app.queue.clearDlq(NOTIFICATION_QUEUE);
    await harness.close();
  });

  /** An anonymous consumer's filed chamado, plus an admin and a mediator with an e-mail. */
  async function setup() {
    const companyId = harness.company.id;
    const sector = await insertSector(harness.db, companyId, 'Atendimento');
    const category = await insertCategory(harness.db, companyId, 'Cobrança');
    const admin = await insertEmployee(harness.db, {
      companyId,
      cpf: '30000000001',
      code: 'ADMIN',
      sectorId: null,
    });
    const mediator = await insertEmployee(harness.db, {
      companyId,
      cpf: '30000000002',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    await harness.db
      .update(employee)
      .set({ email: 'mediator@example.com' })
      .where(eq(employee.id, mediator.id));
    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Cobrança em dobro',
    });
    expect(filed.statusCode).toBe(201);
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
    return {
      ticketId,
      consumer,
      adminBrowser: await signInEmployee(harness, admin.id),
      mediator,
    };
  }

  async function drain() {
    const worker = createNotificationWorker({
      db: harness.db,
      mailer: harness.mailer,
      log: harness.app.log,
      maxAttempts: harness.config.redis.queue.maxAttempts,
    });
    for (let guard = 0; guard < 100; guard++) {
      if (!(await harness.app.queue.processNext(worker))) {
        return;
      }
    }
    throw new Error('drain did not terminate');
  }

  const outboxFor = (ticketId: string) =>
    harness.db.select().from(notificationOutbox).where(eq(notificationOutbox.ticketId, ticketId));

  it('records an outbox e-mail alongside the in-app notification on submission', async () => {
    const { ticketId } = await setup();
    const rows = await outboxFor(ticketId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      channel: 'EMAIL',
      status: 'PENDING',
      type: 'STATUS_CHANGED',
      recipientKind: 'CONSUMER',
    });
    const inApp = await harness.db
      .select()
      .from(notification)
      .where(eq(notification.ticketId, ticketId));
    expect(inApp).toHaveLength(1);
  });

  it('queues an e-mail for the new assignee on reassignment', async () => {
    const { ticketId, adminBrowser, mediator } = await setup();
    const assigned = await adminBrowser.post(`/api/tickets/${ticketId}/assign`, {
      assigneeId: mediator.id,
    });
    expect(assigned.statusCode).toBe(200);
    const rows = await outboxFor(ticketId);
    const toMediator = rows.filter(
      (r) => r.recipientKind === 'EMPLOYEE' && r.recipientId === mediator.id,
    );
    expect(toMediator).toHaveLength(1);
  });

  it('polls, sends through the mailer, and marks the row SENT', async () => {
    const { ticketId, adminBrowser, mediator } = await setup();
    await adminBrowser.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediator.id });

    const queued = await pollOutbox(harness.app, 50);
    expect(queued).toBeGreaterThan(0);
    await drain();

    // Only the mediator has an address; the anonymous consumer's rows are skipped.
    expect(harness.mailer.sent).toHaveLength(1);
    expect(harness.mailer.sent[0]).toMatchObject({ to: 'mediator@example.com' });
    const [mediatorRow] = await harness.db
      .select()
      .from(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.recipientKind, 'EMPLOYEE'),
          eq(notificationOutbox.recipientId, mediator.id),
        ),
      );
    expect(mediatorRow?.status).toBe('SENT');
    expect(mediatorRow?.sentAt).not.toBeNull();
  });

  it('retries polling after enqueue fails and delivers the e-mail', async () => {
    const { ticketId, adminBrowser, mediator } = await setup();
    await adminBrowser.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediator.id });
    const enqueue = vi
      .spyOn(harness.app.queue, 'enqueue')
      .mockRejectedValueOnce(new Error('redis'));
    await expect(pollOutbox(harness.app, 50)).rejects.toThrow('redis');
    enqueue.mockRestore();
    const [row] = await harness.db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.recipientId, mediator.id));
    expect(row?.status).toBe('PENDING');
    await pollOutbox(harness.app, 50);
    await drain();
    const [delivered] = await harness.db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.recipientId, mediator.id));
    expect(delivered?.status).toBe('SENT');
  });

  it('skips a recipient that has no e-mail address', async () => {
    const { ticketId } = await setup();
    await pollOutbox(harness.app, 50);
    await drain();
    expect(harness.mailer.sent).toHaveLength(0);
    const rows = await outboxFor(ticketId);
    expect(rows.every((r) => r.status === 'SKIPPED')).toBe(true);
  });

  it('retries a failing send, then dead-letters it and marks the row FAILED', async () => {
    const { ticketId, adminBrowser, mediator } = await setup();
    await adminBrowser.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediator.id });
    harness.mailer.fail = true;

    await pollOutbox(harness.app, 50);
    await drain();

    expect(await harness.app.queue.dlqSize(NOTIFICATION_QUEUE)).toBe(1);
    const [mediatorRow] = await harness.db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.recipientId, mediator.id));
    expect(mediatorRow?.status).toBe('FAILED');
    expect(mediatorRow?.attempts).toBe(harness.config.redis.queue.maxAttempts);
    expect(harness.mailer.sent).toHaveLength(0);
  });
});
