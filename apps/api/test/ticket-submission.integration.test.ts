import { randomUUID } from 'node:crypto';

import {
  NotificationPage,
  SubmitTicketResponse,
  TicketEventList,
  TicketPage,
  TicketResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { category, sector, ticket } from '../src/db/schema';
import { insertCategory, insertCompany, insertSector } from './support/fixtures';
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

  it('centralizes anonymous access around the ticket tracking code and allows only one ticket', async () => {
    const owner = new Browser(harness.app, harness.company.slug);
    await owner.csrf();
    const minted = (await owner.post('/api/auth/anonymous')).json<{ accessKey: string }>();
    await owner.csrf();

    const selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
    const payload = {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Entrega atrasada',
    };
    const key = randomUUID();
    const first = await owner.send(
      { method: 'POST', url: '/api/tickets', payload, headers: { 'idempotency-key': key } },
      true,
    );
    expect(first.statusCode).toBe(201);
    const created = SubmitTicketResponse.parse(first.json());

    // Retrying with the same Idempotency-Key replays cleanly.
    const replay = await owner.send(
      { method: 'POST', url: '/api/tickets', payload, headers: { 'idempotency-key': key } },
      true,
    );
    expect(replay.statusCode).toBe(201);
    expect(SubmitTicketResponse.parse(replay.json()).ticket.id).toBe(created.ticket.id);

    // Concurrent or subsequent submissions by the same anonymous consumer are refused with 409.
    const duplicates = await Promise.all([
      owner.post('/api/tickets', payload),
      owner.post('/api/tickets', { ...payload, problem: 'Segundo problema' }),
    ]);
    for (const duplicate of duplicates) {
      expect(duplicate.statusCode).toBe(409);
    }
    expect(TicketPage.parse((await owner.get('/api/tickets')).json()).pagination.total).toBe(1);

    // A fresh browser signs back in with the ticket's tracking code and cannot reuse the pre-ticket code.
    const staleAttempt = new Browser(harness.app, harness.company.slug);
    await staleAttempt.csrf();
    expect((await staleAttempt.post('/api/auth/key', { key: minted.accessKey })).statusCode).toBe(
      401,
    );

    const returning = new Browser(harness.app, harness.company.slug);
    await returning.csrf();
    expect(
      (
        await returning.post('/api/auth/key', {
          key: created.trackingCode.replaceAll('-', '').toLowerCase(),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      TicketResponse.parse(
        (
          await returning.get(
            `/api/tickets/by-code/${created.trackingCode.replaceAll('-', '').toLowerCase()}`,
          )
        ).json(),
      ).id,
    ).toBe(created.ticket.id);
  });

  it('still allows identified consumers to file multiple tickets and rejects key login with their codes', async () => {
    const browser = new Browser(harness.app, harness.company.slug);
    await browser.csrf();
    expect(
      (
        await browser.post('/api/auth/register', {
          name: 'Ana Silva',
          email: 'ana@example.com',
          password: 'UmaSenhaSegura123!',
        })
      ).statusCode,
    ).toBe(201);
    await browser.csrf();
    expect(
      (
        await browser.post('/api/auth/login', {
          email: 'ana@example.com',
          password: 'UmaSenhaSegura123!',
        })
      ).statusCode,
    ).toBe(200);
    await browser.csrf();

    const selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
    const first = SubmitTicketResponse.parse(
      (
        await browser.post('/api/tickets', {
          type: 'RECLAMACAO',
          categoryId: selected.id,
          problem: 'Primeira',
        })
      ).json(),
    );
    const second = await browser.post('/api/tickets', {
      type: 'DENUNCIA',
      categoryId: selected.id,
      problem: 'Segunda',
    });
    expect(second.statusCode).toBe(201);

    const intruder = new Browser(harness.app, harness.company.slug);
    await intruder.csrf();
    expect((await intruder.post('/api/auth/key', { key: first.trackingCode })).statusCode).toBe(
      401,
    );
  });

  it('auto-routes DENUNCIA submissions to category.defaultSectorId when enabled, and preserves RECLAMACAO', async () => {
    const complianceSector = await insertSector(harness.db, harness.company.id, 'Compliance');
    const disabledSector = await insertSector(harness.db, harness.company.id, 'Arquivo');
    await harness.db
      .update(sector)
      .set({ enabled: false })
      .where(eq(sector.id, disabledSector.id));

    const enabledCat = await insertCategory(harness.db, harness.company.id, 'Conduta');
    await harness.db
      .update(category)
      .set({ defaultSectorId: complianceSector.id })
      .where(eq(category.id, enabledCat.id));

    const disabledCat = await insertCategory(harness.db, harness.company.id, 'Legado');
    await harness.db
      .update(category)
      .set({ defaultSectorId: disabledSector.id })
      .where(eq(category.id, disabledCat.id));

    // 1) DENUNCIA with enabled defaultSectorId -> ROUTED + SUBMITTED and SYSTEM ROUTED events.
    const whistleblower = await visitor();
    const routedRes = await whistleblower.post('/api/tickets', {
      type: 'DENUNCIA',
      categoryId: enabledCat.id,
      problem: 'Relato confidencial de conduta',
    });
    expect(routedRes.statusCode, routedRes.body).toBe(201);
    const routed = SubmitTicketResponse.parse(routedRes.json());
    expect(routed.ticket.status).toBe('ROUTED');
    expect(routed.ticket.sectorId).toBe(complianceSector.id);
    expect(routed.ticket.sectorName).toBe('Compliance');
    const events = TicketEventList.parse(
      (await whistleblower.get(`/api/tickets/${routed.ticket.id}/events`)).json(),
    );
    expect(events.map((e) => ({ kind: e.kind, actorKind: e.actor.kind, note: e.note }))).toEqual([
      { kind: 'SUBMITTED', actorKind: 'CONSUMER', note: null },
      { kind: 'ROUTED', actorKind: 'SYSTEM', note: 'Compliance' },
    ]);

    // 2) DENUNCIA with disabled defaultSectorId -> stays SUBMITTED, sectorId null.
    const secondVisitor = await visitor();
    const unroutedRes = await secondVisitor.post('/api/tickets', {
      type: 'DENUNCIA',
      categoryId: disabledCat.id,
      problem: 'Relato sem setor ativo',
    });
    expect(unroutedRes.statusCode).toBe(201);
    const unrouted = SubmitTicketResponse.parse(unroutedRes.json());
    expect(unrouted.ticket.status).toBe('SUBMITTED');
    expect(unrouted.ticket.sectorId).toBeNull();

    // 3) RECLAMACAO on the same category with enabled defaultSectorId -> stays SUBMITTED.
    const customer = await visitor();
    const complaintRes = await customer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: enabledCat.id,
      problem: 'Reclamação comum',
    });
    expect(complaintRes.statusCode).toBe(201);
    const complaint = SubmitTicketResponse.parse(complaintRes.json());
    expect(complaint.ticket.status).toBe('SUBMITTED');
    expect(complaint.ticket.sectorId).toBeNull();
  });
});
