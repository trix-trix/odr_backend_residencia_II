import { randomUUID } from 'node:crypto';

import {
  NotificationPage,
  SubmitTicketResponse,
  TicketPage,
  TicketResponse,
} from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { ticket } from '../src/db/schema';
import { insertCategory, insertCompany } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

describe('consumer ticket submission and notifications', () => {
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

  async function visitor(company = harness.company.slug) {
    const browser = new Browser(harness.app, company);
    await browser.csrf();
    expect((await browser.post('/api/auth/anonymous')).statusCode).toBe(201);
    await browser.csrf();
    return browser;
  }
  async function submit(browser: Browser) {
    const selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
    const body = {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Entrega atrasada',
      details: 'Ainda não recebi',
      incidentDate: '2026-01-01',
      involved: 'Transportadora',
      proposedSolution: 'Reembolso',
    };
    const key = randomUUID();
    const post = (payload = body) =>
      browser.send(
        { method: 'POST', url: '/api/tickets', payload, headers: { 'idempotency-key': key } },
        true,
      );
    const response = await post();
    expect(response.statusCode, response.body).toBe(201);
    return { created: SubmitTicketResponse.parse(response.json()), post, body };
  }
  it('persists submission details, history and a readable notification atomically', async () => {
    const browser = await visitor();
    const { created, body } = await submit(browser);
    expect(created.ticket).toMatchObject({ ...body, status: 'SUBMITTED' });
    expect(
      TicketResponse.parse((await browser.get(`/api/tickets/${created.ticket.id}`)).json()),
    ).toEqual(created.ticket);
    const page = TicketPage.parse((await browser.get('/api/tickets')).json());
    expect(page.data.map((row) => row.id)).toEqual([created.ticket.id]);
    expect(page.pagination.total).toBe(1);
    expect(
      (await browser.get(`/api/tickets/${created.ticket.id}/events`)).json<unknown[]>(),
    ).toHaveLength(1);
    const notifications = NotificationPage.parse(
      (await browser.get('/api/notifications?unread=true')).json(),
    );
    expect(notifications.data).toHaveLength(1);
    expect((await browser.get('/api/notifications/unread-count')).json()).toEqual({ count: 1 });
    const id = notifications.data[0]!.id;
    expect((await browser.post(`/api/notifications/${id}/read`)).statusCode).toBe(200);
    expect((await browser.get('/api/notifications/unread-count')).json()).toEqual({ count: 0 });
    expect((await browser.post('/api/notifications/read-all')).statusCode).toBe(204);
  });
  it('replays concurrent submissions without creating duplicate tickets or notifications', async () => {
    const browser = await visitor();
    const { created, post, body } = await submit(browser);
    const retries = await Promise.all([post(), post()]);
    for (const retry of retries)
      expect(SubmitTicketResponse.parse(retry.json()).ticket.id).toBe(created.ticket.id);
    expect((await post({ ...body, problem: 'Changed' })).statusCode).toBe(409);
    expect(TicketPage.parse((await browser.get('/api/tickets')).json()).pagination.total).toBe(1);
    expect(
      NotificationPage.parse((await browser.get('/api/notifications')).json()).pagination.total,
    ).toBe(1);
  });
  it('treats the same key in another letter case as the same key', async () => {
    const browser = await visitor();
    const { created, body } = await submit(browser);
    const stored = await harness.db.select().from(ticket);
    expect(stored).toHaveLength(1);
    const key = stored[0]!.submissionKey!;
    const send = (header: string, payload = body) =>
      browser.send(
        { method: 'POST', url: '/api/tickets', payload, headers: { 'idempotency-key': header } },
        true,
      );
    const retries = await Promise.all([send(key.toUpperCase()), send(key.toUpperCase())]);
    for (const retry of retries)
      expect(SubmitTicketResponse.parse(retry.json()).ticket.id).toBe(created.ticket.id);
    expect((await send(key.toUpperCase(), { ...body, problem: 'Changed' })).statusCode).toBe(409);
    expect(await harness.db.select().from(ticket)).toHaveLength(1);
    expect((await send('not-a-uuid')).statusCode).toBe(400);
  });
  it('requires a category and a date the database can hold', async () => {
    const browser = await visitor();
    const selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
    const body = { type: 'RECLAMACAO', categoryId: selected.id, problem: 'Falha' };
    const missing = await browser.post('/api/tickets', { ...body, categoryId: undefined });
    expect(missing.statusCode).toBe(400);
    expect(missing.json<{ fieldErrors: Record<string, string> }>().fieldErrors).toHaveProperty(
      'categoryId',
    );
    expect(
      (await browser.post('/api/tickets', { ...body, incidentDate: '0000-01-01' })).statusCode,
    ).toBe(400);
    expect(
      (await browser.post('/api/tickets', { ...body, incidentDate: '2026-02-30' })).statusCode,
    ).toBe(400);
    expect((await browser.post('/api/tickets', body)).statusCode).toBe(201);
  });
  it('hides other consumers and companies and rejects foreign categories', async () => {
    const owner = await visitor();
    const { created } = await submit(owner);
    const ownNotice = NotificationPage.parse((await owner.get('/api/notifications')).json())
      .data[0]!;
    const otherCompany = await insertCompany(harness.db, 'other-company');
    for (const outsider of [await visitor(), await visitor(otherCompany.slug)]) {
      expect((await outsider.get(`/api/tickets/${created.ticket.id}`)).statusCode).toBe(404);
      expect((await outsider.get(`/api/tickets/${created.ticket.id}/events`)).statusCode).toBe(404);
      expect(TicketPage.parse((await outsider.get('/api/tickets')).json()).data).toEqual([]);
      expect(
        NotificationPage.parse((await outsider.get('/api/notifications')).json()).data,
      ).toEqual([]);
      expect((await outsider.post(`/api/notifications/${ownNotice.id}/read`)).statusCode).toBe(404);
    }
    const foreign = await insertCategory(harness.db, otherCompany.id, 'Other');
    expect(
      (
        await owner.post('/api/tickets', {
          type: 'RECLAMACAO',
          categoryId: foreign.id,
          problem: 'No',
        })
      ).statusCode,
    ).toBe(400);
  });
  it('requires authentication and CSRF and rejects invalid submissions', async () => {
    expect((await harness.browser().get('/api/tickets')).statusCode).toBe(401);
    expect((await harness.browser().get('/api/notifications')).statusCode).toBe(401);
    const browser = await visitor();
    expect((await browser.post('/api/tickets', {}, false)).statusCode).toBe(403);
    expect((await browser.post('/api/tickets', {})).statusCode).toBe(400);
  });
});
