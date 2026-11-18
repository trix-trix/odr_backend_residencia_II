import { AssigneeList } from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertEmployee, insertSector } from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

describe('GET /api/company/assignees', () => {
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

  async function seedCompanyStaff() {
    const companyId = harness.company.id;
    const db = harness.db;
    const sectorA = await insertSector(db, companyId, 'Setor A');
    const sectorB = await insertSector(db, companyId, 'Setor B');

    const admin = await insertEmployee(db, {
      companyId,
      cpf: '11111111111',
      code: 'ADMIN',
      name: 'Admin Global',
    });

    const managerA = await insertEmployee(db, {
      companyId,
      cpf: '22222222222',
      code: 'MANAGER',
      sectorId: sectorA.id,
      name: 'Gerente Setor A',
    });

    const mediatorA = await insertEmployee(db, {
      companyId,
      cpf: '33333333333',
      code: 'MEDIATOR',
      sectorId: sectorA.id,
      name: 'Mediador Setor A',
    });

    const mediatorB = await insertEmployee(db, {
      companyId,
      cpf: '44444444444',
      code: 'MEDIATOR',
      sectorId: sectorB.id,
      name: 'Mediador Setor B',
    });

    return { sectorA, sectorB, admin, managerA, mediatorA, mediatorB };
  }

  it('allows an administrator to list all enabled employees across sectors', async () => {
    const { admin } = await seedCompanyStaff();
    const browser = await signInEmployee(harness, admin.id);

    const response = await browser.get('/api/company/assignees');
    expect(response.statusCode).toBe(200);

    const list = AssigneeList.parse(response.json());
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(list.some((e) => e.name === 'Mediador Setor A')).toBe(true);
    expect(list.some((e) => e.name === 'Mediador Setor B')).toBe(true);
  });

  it('restricts a sector-scoped manager to only employees in their own sector', async () => {
    const { managerA } = await seedCompanyStaff();
    const browser = await signInEmployee(harness, managerA.id);

    const response = await browser.get('/api/company/assignees');
    expect(response.statusCode).toBe(200);

    const list = AssigneeList.parse(response.json());
    expect(list.length).toBeGreaterThanOrEqual(2);
    expect(list.every((e) => e.sectorId === managerA.sectorId)).toBe(true);
    expect(list.some((e) => e.name === 'Mediador Setor A')).toBe(true);
    expect(list.some((e) => e.name === 'Mediador Setor B')).toBe(false);
  });

  it('refuses access to consumers with 403', async () => {
    await seedCompanyStaff();
    const browser = await signInConsumer(harness);

    const response = await browser.get('/api/company/assignees');
    expect(response.statusCode).toBe(403);
  });

  it('refuses unauthenticated requests with 401', async () => {
    await seedCompanyStaff();
    const browser = harness.browser();

    const response = await browser.get('/api/company/assignees');
    expect(response.statusCode).toBe(401);
  });
});
