import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DEMO_COMPANY, DEMO_STAFF, seedDemo } from '../src/db/demo-data';
import { seedRoles } from '../src/modules/companies/companies';
import { category, company, employee, sector } from '../src/db/schema';
import { type Harness, startHarness } from './support/harness';

describe('demo seed', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness({ STAFF_LOGIN_SIMULATION: 'true' });
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  const counts = async () => ({
    companies: await harness.db.$count(company, eq(company.slug, DEMO_COMPANY.slug)),
    sectors: await harness.db.$count(sector),
    categories: await harness.db.$count(category),
    employees: await harness.db.$count(employee),
  });

  it('creates the company, sectors, categories and staff once, however often it runs', async () => {
    const first = await seedDemo(harness.db);
    expect(first).toMatchObject({
      companyCreated: true,
      sectorsCreated: 2,
      categoriesCreated: 5,
      staffCreated: 4,
    });
    const before = await counts();
    expect(before).toStrictEqual({ companies: 1, sectors: 2, categories: 5, employees: 4 });

    const second = await seedDemo(harness.db);
    expect(second).toMatchObject({
      companyCreated: false,
      sectorsCreated: 0,
      categoriesCreated: 0,
      staffCreated: 0,
    });
    expect(await counts()).toStrictEqual(before);
    expect(second.staff.map((member) => member.roleName)).toStrictEqual([
      'Administrador',
      'Gerente',
      'Mediador',
      'Mediador',
    ]);
  });

  it('adds what is missing to a company made by hand and changes nothing it already has', async () => {
    const created = await harness.db
      .insert(company)
      .values({
        id: crypto.randomUUID(),
        version: 0,
        slug: DEMO_COMPANY.slug,
        legalName: 'Feita à mão',
        tradeName: 'Feita à mão',
        cpfCnpj: DEMO_COMPANY.cpfCnpj,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    await seedRoles(harness.db, created[0]!.id);
    await harness.db.insert(sector).values({
      id: crypto.randomUUID(),
      version: 0,
      companyId: created[0]!.id,
      name: 'Atendimento',
      description: 'Descrição do usuário',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await seedDemo(harness.db);

    expect(result).toMatchObject({ companyCreated: false, sectorsCreated: 1, staffCreated: 4 });
    const [kept] = await harness.db
      .select()
      .from(company)
      .where(eq(company.slug, DEMO_COMPANY.slug));
    expect(kept).toMatchObject({ tradeName: 'Feita à mão', version: 0 });
    const [mine] = await harness.db.select().from(sector).where(eq(sector.name, 'Atendimento'));
    expect(mine).toMatchObject({ description: 'Descrição do usuário', version: 0 });
  });

  it('seeds staff who can sign in through the simulation', async () => {
    await seedDemo(harness.db);
    const visitor = harness.browser();
    visitor.company = DEMO_COMPANY.slug;
    await visitor.csrf();

    for (const member of DEMO_STAFF) {
      const response = await visitor.post('/api/auth/simulated-staff-login', { cpf: member.cpf });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ name: member.name, role: { code: member.code } });
      await visitor.csrf();
    }
  });
});
