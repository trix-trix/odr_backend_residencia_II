import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { SubmitTicketResponse } from '@residencia/contracts';

import {
  insertAnonymousConsumer,
  insertCategory,
  insertCompany,
  insertEmployee,
  insertSector,
  insertTicket,
} from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

describe('authenticated tracking-code lookup', () => {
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

  async function consumer(company = harness.company.slug) {
    const browser = new Browser(harness.app, company);
    await browser.csrf();
    expect((await browser.post('/api/auth/anonymous')).statusCode).toBe(201);
    await browser.csrf();
    return browser;
  }

  async function identifiedConsumer() {
    const browser = new Browser(harness.app, harness.company.slug);
    await browser.csrf();
    expect(
      (
        await browser.post('/api/auth/register', {
          name: 'Ana Consumidora',
          email: 'ana@example.com',
          password: 'UmaSenhaSegura123!abc',
        })
      ).statusCode,
    ).toBe(201);
    await browser.csrf();
    expect(
      (
        await browser.post('/api/auth/login', {
          email: 'ana@example.com',
          password: 'UmaSenhaSegura123!abc',
        })
      ).statusCode,
    ).toBe(200);
    await browser.csrf();
    return browser;
  }

  async function submit(browser: Browser) {
    const selected = await insertCategory(harness.db, harness.company.id, 'Atendimento');
    const response = await browser.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: selected.id,
      problem: 'Consulta pelo código',
    });
    expect(response.statusCode).toBe(201);
    return SubmitTicketResponse.parse(response.json()).ticket;
  }

  it('requires authentication and only returns a caller-readable ticket', async () => {
    const owner = await consumer();
    const ticket = await submit(owner);
    expect(
      (await harness.browser().get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode,
    ).toBe(401);
    expect(
      (await owner.get(`/api/tickets/by-code/%20${ticket.trackingCode.toLowerCase()}%20`))
        .statusCode,
    ).toBe(200);
    const other = await consumer();
    expect((await other.get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode).toBe(404);
    for (const invalidPath of [
      '/api/tickets/by-code/not-a-code',
      '/api/tickets/by-code/ZZZZ-XXXX-2222',
      '/api/tickets/by-code/%20%20',
      `/api/tickets/by-code/${'K'.repeat(40)}`,
    ]) {
      const invalid = await owner.get(invalidPath);
      expect(invalid.statusCode).toBe(404);
      expect(invalid.json()).toMatchObject({ message: 'Ticket not found' });
    }
  });

  it('allows an identified consumer to look up their own ticket', async () => {
    const owner = await identifiedConsumer();
    const ticket = await submit(owner);
    expect(
      (await owner.get(`/api/tickets/by-code/${ticket.trackingCode.toLowerCase()}`)).statusCode,
    ).toBe(200);
  });

  it('does not find a code in another company', async () => {
    const owner = await consumer();
    const ticket = await submit(owner);
    const otherCompany = await insertCompany(harness.db, 'other-company');
    const other = await consumer(otherCompany.slug);
    expect((await other.get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode).toBe(404);
  });

  it('allows assigned staff and scoped TICKET_VIEW_ALL staff only within their sector', async () => {
    const companyId = harness.company.id;
    const sectorA = await insertSector(harness.db, companyId, 'Setor A');
    const sectorB = await insertSector(harness.db, companyId, 'Setor B');
    const selected = await insertCategory(harness.db, companyId, 'Atendimento');
    const filer = await insertAnonymousConsumer(harness.db, companyId);
    const assignedEmployee = await insertEmployee(harness.db, {
      companyId,
      cpf: '10000000001',
      code: 'MEDIATOR',
      sectorId: sectorB.id,
    });
    const managerA = await insertEmployee(harness.db, {
      companyId,
      cpf: '10000000002',
      code: 'MANAGER',
      sectorId: sectorA.id,
    });
    const managerB = await insertEmployee(harness.db, {
      companyId,
      cpf: '10000000003',
      code: 'MANAGER',
      sectorId: sectorB.id,
    });
    const ticket = await insertTicket(harness.db, {
      companyId,
      consumerId: filer.id,
      categoryId: selected.id,
      sectorId: sectorB.id,
      assigneeId: assignedEmployee.id,
    });
    const staff = async (id: string) => {
      const browser = new Browser(harness.app, harness.company.slug);
      expect((await browser.get(`/__test/sign-in/employee/${id}`)).statusCode).toBe(204);
      return browser;
    };
    expect(
      (await (await staff(assignedEmployee.id)).get(`/api/tickets/by-code/${ticket.trackingCode}`))
        .statusCode,
    ).toBe(200);
    expect(
      (await (await staff(managerB.id)).get(`/api/tickets/by-code/${ticket.trackingCode}`))
        .statusCode,
    ).toBe(200);
    expect(
      (await (await staff(managerA.id)).get(`/api/tickets/by-code/${ticket.trackingCode}`))
        .statusCode,
    ).toBe(404);
  });

  it('limits lookups by authenticated account', async () => {
    const owner = await consumer();
    const another = await consumer();
    const ticket = await submit(owner);
    for (let index = 0; index < 30; index += 1) {
      expect((await owner.get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode).toBe(200);
    }
    expect((await owner.get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode).toBe(429);
    // A second authenticated account on the same IP keeps its own bucket.
    expect((await another.get(`/api/tickets/by-code/${ticket.trackingCode}`)).statusCode).toBe(404);
  });
});
