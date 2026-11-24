import { randomUUID } from 'node:crypto';

import { DashboardResponse } from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { satisfactionSurvey, ticketEvent } from '../../../src/db/schema';
import { signInConsumer, signInEmployee } from '../../support/admin';
import {
  insertAnonymousConsumer,
  insertCategory,
  insertEmployee,
  insertSector,
  insertTicket,
} from '../../support/fixtures';
import { type Harness, startHarness } from '../../support/harness';

describe('reports dashboard', () => {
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

  const base = new Date('2026-01-01T00:00:00.000Z');
  const plus = (seconds: number) => new Date(base.getTime() + seconds * 1000);

  async function event(
    ticketId: string,
    kind: string,
    actorId: string,
    occurredAt: Date,
  ): Promise<void> {
    await harness.db.insert(ticketEvent).values({
      id: randomUUID(),
      version: 0,
      companyId: harness.company.id,
      ticketId,
      kind: kind as never,
      actorKind: 'EMPLOYEE',
      actorId,
      occurredAt,
    });
  }

  async function answer(ticketId: string, consumerId: string, score: number): Promise<void> {
    await harness.db.insert(satisfactionSurvey).values({
      id: randomUUID(),
      version: 0,
      companyId: harness.company.id,
      ticketId,
      consumerId,
      status: 'ANSWERED',
      score,
      answeredAt: base,
      createdAt: base,
    });
  }

  /** Two chamados with replies, a recorded (dis)agreement each, and two answered surveys. */
  async function world() {
    const companyId = harness.company.id;
    const sectorA = await insertSector(harness.db, companyId, 'Atendimento');
    const sectorB = await insertSector(harness.db, companyId, 'Financeiro');
    const category = await insertCategory(harness.db, companyId, 'Cobrança');
    const staff = await insertEmployee(harness.db, {
      companyId,
      cpf: '50000000009',
      code: 'MEDIATOR',
      sectorId: sectorA.id,
    });
    const consumer = await insertAnonymousConsumer(harness.db, companyId);

    const t1 = await insertTicket(harness.db, {
      companyId,
      consumerId: consumer.id,
      categoryId: category.id,
      sectorId: sectorA.id,
      status: 'SUBMITTED',
      createdAt: base,
      updatedAt: base,
    });
    const t2 = await insertTicket(harness.db, {
      companyId,
      consumerId: consumer.id,
      categoryId: category.id,
      sectorId: sectorA.id,
      status: 'RESOLVED',
      resolutionPath: 'NEGOTIATION',
      resolvedAt: plus(300),
      createdAt: base,
      updatedAt: base,
    });
    await event(t1.id, 'REPLIED', staff.id, plus(60));
    await event(t2.id, 'REPLIED', staff.id, plus(120));
    await event(t1.id, 'NO_AGREEMENT_RECORDED', staff.id, plus(200));
    await event(t2.id, 'AGREEMENT_RECORDED', staff.id, plus(200));
    await answer(t1.id, consumer.id, 4);
    await answer(t2.id, consumer.id, 5);

    return { companyId, sectorA, sectorB, category, consumer };
  }

  it('aggregates volumes, response time, agreement rate and satisfaction', async () => {
    const w = await world();
    const admin = await insertEmployee(harness.db, {
      companyId: w.companyId,
      cpf: '50000000001',
      code: 'ADMIN',
      sectorId: null,
    });
    const response = await (await signInEmployee(harness, admin.id)).get('/api/reports/dashboard');
    expect(response.statusCode).toBe(200);
    const body = DashboardResponse.parse(response.json());

    expect(body.total).toBe(2);
    expect(body.byType).toContainEqual({ type: 'RECLAMACAO', count: 2 });
    expect(body.byCategory).toContainEqual({
      categoryId: w.category.id,
      categoryName: 'Cobrança',
      count: 2,
    });
    expect(body.byResolutionPath).toContainEqual({ resolutionPath: 'NEGOTIATION', count: 1 });
    // (60s + 120s) / 2.
    expect(body.avgResponseTimeSeconds).toBe(90);
    // One agreement out of one agreement and one non-agreement.
    expect(body.agreementRate).toBe(0.5);
    expect(body.satisfaction.responses).toBe(2);
    expect(body.satisfaction.average).toBe(4.5);
    expect(body.satisfaction.distribution).toEqual([
      { score: 4, count: 1 },
      { score: 5, count: 1 },
    ]);
  });

  it('bounds a sector manager to their own sector', async () => {
    const w = await world();
    // A chamado in another sector the manager must not count.
    await insertTicket(harness.db, {
      companyId: w.companyId,
      consumerId: w.consumer.id,
      categoryId: w.category.id,
      sectorId: w.sectorB.id,
      status: 'SUBMITTED',
      createdAt: base,
      updatedAt: base,
    });
    const manager = await insertEmployee(harness.db, {
      companyId: w.companyId,
      cpf: '50000000002',
      code: 'MANAGER',
      sectorId: w.sectorA.id,
    });
    const body = DashboardResponse.parse(
      (await (await signInEmployee(harness, manager.id)).get('/api/reports/dashboard')).json(),
    );
    // Only the two sector-A chamados, not the sector-B one.
    expect(body.total).toBe(2);
  });

  it('refuses callers without REPORT_VIEW', async () => {
    const w = await world();
    const mediator = await insertEmployee(harness.db, {
      companyId: w.companyId,
      cpf: '50000000003',
      code: 'MEDIATOR',
      sectorId: w.sectorA.id,
    });
    expect(
      (await (await signInEmployee(harness, mediator.id)).get('/api/reports/dashboard')).statusCode,
    ).toBe(403);
    const consumer = await signInConsumer(harness);
    expect((await consumer.get('/api/reports/dashboard')).statusCode).toBe(403);
  });
});
