import { randomUUID } from 'node:crypto';

import { CategoryList, type CategoryResponse, type SectorResponse } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { category, sector } from '../src/db/schema';
import {
  patch,
  requestMeetingAConcurrentEdit,
  signInConsumer,
  signInEmployee,
  signInStaff,
  validCpf,
} from './support/admin';
import {
  insertCategory,
  insertCompany,
  insertEmployeeWithRole,
  insertRole,
  insertSector,
} from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

const ADMIN_CPF = validCpf('111444777');

describe('administration of the catalog', () => {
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

  const categoryRow = async (id: string) =>
    (await harness.db.select().from(category).where(eq(category.id, id)))[0]!;
  const sectorRow = async (id: string) =>
    (await harness.db.select().from(sector).where(eq(sector.id, id)))[0]!;

  describe('categories', () => {
    it('turns away visitors, consumers and staff without INSTALLATION_CONFIGURE', async () => {
      const calls = [
        ['GET', '/api/admin/categories', undefined],
        ['POST', '/api/admin/categories', { name: 'X' }],
        ['PATCH', `/api/admin/categories/${randomUUID()}`, { enabled: false }],
      ] as const;
      const visitor = harness.browser();
      await visitor.csrf();
      const callers: [number, Awaited<ReturnType<typeof signInConsumer>>][] = [
        [401, visitor],
        [403, await signInConsumer(harness)],
        [403, await signInStaff(harness, 'MEDIATOR', validCpf('222333444'))],
        // Holds neither CATEGORY_MANAGE nor INSTALLATION_CONFIGURE.
        [403, await signInStaff(harness, 'MANAGER', validCpf('333444555'))],
      ];
      for (const [status, caller] of callers) {
        for (const [method, url, payload] of calls) {
          const response = await caller.send(
            { method, url, ...(payload ? { payload } : {}) },
            true,
          );
          expect(response.statusCode, `${status} ${method} ${url}`).toBe(status);
        }
      }
    });

    it('lists every category, disabled ones included, while the public list hides them', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertCategory(harness.db, other.id, 'Alheia');
      const home = await insertSector(harness.db, harness.company.id, 'Atendimento');
      await insertCategory(harness.db, harness.company.id, 'Cobrança', {
        sectorId: home.id,
        priority: 'HIGH',
      });
      const off = await insertCategory(harness.db, harness.company.id, 'Antiga');
      await harness.db.update(category).set({ enabled: false }).where(eq(category.id, off.id));

      const listed = CategoryList.parse((await admin.get('/api/admin/categories')).json());
      expect(listed.map((row) => [row.name, row.enabled])).toStrictEqual([
        ['Antiga', false],
        ['Cobrança', true],
      ]);
      expect(listed[1]).toMatchObject({ defaultSectorId: home.id, defaultPriority: 'HIGH' });
      const open = CategoryList.parse((await admin.get('/api/categories')).json());
      expect(open.map((row) => row.name)).toStrictEqual(['Cobrança']);
    });

    it('creates a category with and without defaults', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const home = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const full = await admin.post('/api/admin/categories', {
        name: '  Cobrança indevida ',
        description: 'Valores não contratados',
        defaultSectorId: home.id,
        defaultPriority: 'MEDIUM',
      });
      expect(full.statusCode, full.body).toBe(201);
      expect(full.json<CategoryResponse>()).toMatchObject({
        name: 'Cobrança indevida',
        description: 'Valores não contratados',
        defaultSectorId: home.id,
        defaultPriority: 'MEDIUM',
        enabled: true,
      });
      expect(full.json()).not.toHaveProperty('companyId');
      expect(await categoryRow(full.json<CategoryResponse>().id)).toMatchObject({
        companyId: harness.company.id,
        version: 0,
      });

      const bare = await admin.post('/api/admin/categories', { name: 'Outros' });
      expect(bare.statusCode, bare.body).toBe(201);
      expect(bare.json()).toMatchObject({
        description: null,
        defaultSectorId: null,
        defaultPriority: null,
      });
      // It is offered to consumers at once.
      const offered = (await admin.get('/api/categories')).json<CategoryResponse[]>();
      expect(offered.map((row) => row.name)).toStrictEqual(['Cobrança indevida', 'Outros']);
    });

    it('rejects invalid input, and a default sector that is not in this company', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreign = await insertSector(harness.db, other.id, 'Alheio');
      for (const body of [
        {},
        { name: ' ' },
        { name: 'x'.repeat(121) },
        { name: 'X', defaultPriority: 'URGENT' },
        { name: 'X', defaultSectorId: 'sector' },
      ]) {
        expect(
          (await admin.post('/api/admin/categories', body)).statusCode,
          JSON.stringify(body),
        ).toBe(400);
      }
      for (const defaultSectorId of [randomUUID(), foreign.id]) {
        const response = await admin.post('/api/admin/categories', { name: 'X', defaultSectorId });
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json<{ message: string }>().message).toBe('Sector does not exist');
      }
      expect(await harness.db.$count(category)).toBe(0);
    });

    it('answers 409 to a name taken in this company only', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertCategory(harness.db, other.id, 'Cobrança');
      expect((await admin.post('/api/admin/categories', { name: 'Cobrança' })).statusCode).toBe(
        201,
      );
      const again = await admin.post('/api/admin/categories', { name: 'Cobrança' });
      expect(again.statusCode).toBe(409);
      expect(again.json<{ message: string }>().message).toMatch(/name/);

      const second = (
        await admin.post('/api/admin/categories', { name: 'Entrega' })
      ).json<CategoryResponse>();
      expect(
        (await patch(admin, `/api/admin/categories/${second.id}`, { name: 'Cobrança' })).statusCode,
      ).toBe(409);
      expect(await categoryRow(second.id)).toMatchObject({ name: 'Entrega', version: 0 });
    });

    it('updates a category and increments the version', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const home = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const made = await insertCategory(harness.db, harness.company.id, 'Cobrança', {
        sectorId: home.id,
        priority: 'LOW',
      });
      const url = `/api/admin/categories/${made.id}`;

      const renamed = await patch(admin, url, { name: 'Cobrança indevida', enabled: false });
      expect(renamed.statusCode, renamed.body).toBe(200);
      expect(renamed.json()).toMatchObject({
        name: 'Cobrança indevida',
        enabled: false,
        defaultSectorId: home.id,
        defaultPriority: 'LOW',
      });
      expect(await categoryRow(made.id)).toMatchObject({ version: 1 });
      expect((await admin.get('/api/categories')).json()).toStrictEqual([]);

      const cleared = await patch(admin, url, {
        defaultSectorId: null,
        defaultPriority: null,
        description: null,
        enabled: true,
      });
      expect(cleared.json()).toMatchObject({
        defaultSectorId: null,
        defaultPriority: null,
        description: null,
        enabled: true,
        name: 'Cobrança indevida',
      });
      expect(await categoryRow(made.id)).toMatchObject({ version: 2 });
    });

    it('rejects bad updates and other companies’ categories', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreignSector = await insertSector(harness.db, other.id, 'Alheio');
      const foreign = await insertCategory(harness.db, other.id, 'Alheia');
      const mine = await insertCategory(harness.db, harness.company.id, 'Minha');
      const url = `/api/admin/categories/${mine.id}`;

      for (const body of [{}, { name: '' }, { enabled: 'sim' }, { defaultPriority: 'URGENT' }]) {
        expect((await patch(admin, url, body)).statusCode, JSON.stringify(body)).toBe(400);
      }
      expect((await patch(admin, url, { defaultSectorId: randomUUID() })).statusCode).toBe(400);
      expect((await patch(admin, url, { defaultSectorId: foreignSector.id })).statusCode).toBe(400);
      expect((await patch(admin, '/api/admin/categories/nope', { name: 'x' })).statusCode).toBe(
        400,
      );
      expect(
        (await patch(admin, `/api/admin/categories/${randomUUID()}`, { name: 'x' })).statusCode,
      ).toBe(404);
      expect(
        (await patch(admin, `/api/admin/categories/${foreign.id}`, { enabled: false })).statusCode,
      ).toBe(404);
      expect(await categoryRow(foreign.id)).toMatchObject({ enabled: true, version: 0 });
      expect(await categoryRow(mine.id)).toMatchObject({ version: 0 });
    });

    it('answers 409 when the category changed after it was read', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const made = await insertCategory(harness.db, harness.company.id, 'Cobrança');
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx
            .update(category)
            .set({ description: 'elsewhere', version: 1 })
            .where(eq(category.id, made.id)),
        () => patch(admin, `/api/admin/categories/${made.id}`, { name: 'Mine' }),
      );
      expect(response.statusCode, response.body).toBe(409);
      expect(await categoryRow(made.id)).toMatchObject({ name: 'Cobrança', version: 1 });
    });

    it('answers 409 to a version the client read before another edit', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const made = await insertCategory(harness.db, harness.company.id, 'Cobrança');
      const url = `/api/admin/categories/${made.id}`;
      const [listed] = (await admin.get('/api/admin/categories')).json<CategoryResponse[]>();
      expect(listed).toMatchObject({ id: made.id, version: 0 });

      const first = await patch(admin, url, { name: 'Primeira', version: 0 });
      expect(first.statusCode, first.body).toBe(200);
      expect(first.json()).toMatchObject({ name: 'Primeira', version: 1 });

      const stale = await patch(admin, url, { name: 'Atrasada', version: 0 });
      expect(stale.statusCode, stale.body).toBe(409);
      expect(stale.json()).toMatchObject({ code: 'VERSION_CONFLICT' });
      expect(await categoryRow(made.id)).toMatchObject({ name: 'Primeira', version: 1 });

      // A body carrying only the version changes nothing and is refused as empty.
      expect((await patch(admin, url, { version: 1 })).statusCode).toBe(400);
    });
  });

  describe('sectors', () => {
    it('turns away visitors, consumers and staff without SECTOR_MANAGE from the writes', async () => {
      const calls = [
        ['POST', '/api/company/sectors', { name: 'X' }],
        ['PATCH', `/api/company/sectors/${randomUUID()}`, { enabled: false }],
      ] as const;
      const visitor = harness.browser();
      await visitor.csrf();
      const callers: [number, Awaited<ReturnType<typeof signInConsumer>>][] = [
        [401, visitor],
        [403, await signInConsumer(harness)],
        [403, await signInStaff(harness, 'MEDIATOR', validCpf('222333444'))],
        [403, await signInStaff(harness, 'MANAGER', validCpf('333444555'))],
      ];
      for (const [status, caller] of callers) {
        for (const [method, url, payload] of calls) {
          const response = await caller.send({ method, url, payload }, true);
          expect(response.statusCode, `${status} ${method} ${url}`).toBe(status);
        }
      }
    });

    it('lists every sector of the company to any staff account, and to no one else', async () => {
      const other = await insertCompany(harness.db, 'other-company');
      await insertSector(harness.db, other.id, 'Alheio');
      await insertSector(harness.db, harness.company.id, 'Atendimento');
      await insertSector(harness.db, harness.company.id, 'Financeiro');

      const visitor = harness.browser();
      await visitor.csrf();
      expect((await visitor.get('/api/company/sectors')).statusCode).toBe(401);
      expect((await (await signInConsumer(harness)).get('/api/company/sectors')).statusCode).toBe(
        403,
      );

      // A mediator holds neither SECTOR_MANAGE nor a sector, and still sees the whole list.
      const mediator = await signInStaff(harness, 'MEDIATOR', validCpf('222333444'));
      const response = await mediator.get('/api/company/sectors');
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json<SectorResponse[]>().map((row) => row.name)).toStrictEqual([
        'Atendimento',
        'Financeiro',
      ]);
      // Reading is not writing.
      expect((await mediator.post('/api/company/sectors', { name: 'Novo' })).statusCode).toBe(403);
    });

    it('creates, lists and updates sectors for an installation-wide holder', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertSector(harness.db, other.id, 'Alheio');

      const created = await admin.post('/api/company/sectors', {
        name: '  Atendimento ',
        description: 'Primeira linha',
      });
      expect(created.statusCode, created.body).toBe(201);
      const made = created.json<SectorResponse>();
      expect(made).toStrictEqual({
        id: made.id,
        name: 'Atendimento',
        description: 'Primeira linha',
        enabled: true,
        version: 0,
      });
      expect(await sectorRow(made.id)).toMatchObject({ companyId: harness.company.id, version: 0 });
      await admin.post('/api/company/sectors', { name: 'Financeiro' });

      const listed = (await admin.get('/api/company/sectors')).json<SectorResponse[]>();
      expect(listed.map((row) => row.name)).toStrictEqual(['Atendimento', 'Financeiro']);

      const changed = await patch(admin, `/api/company/sectors/${made.id}`, {
        name: 'SAC',
        description: null,
        enabled: false,
      });
      expect(changed.statusCode, changed.body).toBe(200);
      expect(changed.json()).toStrictEqual({
        id: made.id,
        name: 'SAC',
        description: null,
        enabled: false,
        version: 1,
      });
      expect(await sectorRow(made.id)).toMatchObject({ version: 1 });
    });

    it('rejects invalid input, duplicates and other companies’ sectors', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreign = await insertSector(harness.db, other.id, 'Atendimento');
      for (const body of [
        {},
        { name: '' },
        { name: 'x'.repeat(121) },
        { name: 'X', description: 'x'.repeat(256) },
      ]) {
        expect(
          (await admin.post('/api/company/sectors', body)).statusCode,
          JSON.stringify(body),
        ).toBe(400);
      }
      // The same name in another company is no clash.
      const mine = (
        await admin.post('/api/company/sectors', { name: 'Atendimento' })
      ).json<SectorResponse>();
      expect((await admin.post('/api/company/sectors', { name: 'Atendimento' })).statusCode).toBe(
        409,
      );
      const second = (
        await admin.post('/api/company/sectors', { name: 'Vendas' })
      ).json<SectorResponse>();
      expect(
        (await patch(admin, `/api/company/sectors/${second.id}`, { name: 'Atendimento' }))
          .statusCode,
      ).toBe(409);

      for (const body of [{}, { name: '' }, { enabled: 'sim' }]) {
        expect(
          (await patch(admin, `/api/company/sectors/${mine.id}`, body)).statusCode,
          JSON.stringify(body),
        ).toBe(400);
      }
      expect((await patch(admin, '/api/company/sectors/nope', { name: 'x' })).statusCode).toBe(400);
      expect(
        (await patch(admin, `/api/company/sectors/${randomUUID()}`, { name: 'x' })).statusCode,
      ).toBe(404);
      expect(
        (await patch(admin, `/api/company/sectors/${foreign.id}`, { enabled: false })).statusCode,
      ).toBe(404);
      expect(await sectorRow(foreign.id)).toMatchObject({ enabled: true, version: 0 });
    });

    it('answers 409 when the sector changed after it was read', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const made = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx
            .update(sector)
            .set({ description: 'elsewhere', version: 1 })
            .where(eq(sector.id, made.id)),
        () => patch(admin, `/api/company/sectors/${made.id}`, { name: 'Mine' }),
      );
      expect(response.statusCode, response.body).toBe(409);
      expect(await sectorRow(made.id)).toMatchObject({ name: 'Atendimento', version: 1 });
    });

    it('answers 409 to a stale sector version and accepts the current one', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const made = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const url = `/api/company/sectors/${made.id}`;

      const stale = await patch(admin, url, { name: 'Outro', version: 3 });
      expect(stale.statusCode, stale.body).toBe(409);
      const current = await patch(admin, url, { name: 'Outro', version: 0 });
      expect(current.statusCode, current.body).toBe(200);
      expect(current.json()).toMatchObject({ name: 'Outro', version: 1 });
    });

    describe('for a holder whose role is narrower than the installation', () => {
      async function sectorManager(sectorId: string | null) {
        const narrow = await insertRole(harness.db, {
          companyId: harness.company.id,
          name: 'Coordenador',
          permissions: ['SECTOR_MANAGE'],
          scope: 'SECTOR',
        });
        const member = await insertEmployeeWithRole(harness.db, {
          companyId: harness.company.id,
          cpf: validCpf('444555666'),
          roleId: narrow.id,
          sectorId,
        });
        return signInEmployee(harness, member.id);
      }

      it('lists every sector but writes only their own', async () => {
        const mine = await insertSector(harness.db, harness.company.id, 'Meu setor');
        const theirs = await insertSector(harness.db, harness.company.id, 'Outro setor');
        const coordinator = await sectorManager(mine.id);

        const listed = (await coordinator.get('/api/company/sectors')).json<SectorResponse[]>();
        expect(listed.map((row) => row.id).sort()).toStrictEqual([mine.id, theirs.id].sort());

        const own = await patch(coordinator, `/api/company/sectors/${mine.id}`, {
          description: 'Nova',
        });
        expect(own.statusCode, own.body).toBe(200);
        expect(await sectorRow(mine.id)).toMatchObject({ description: 'Nova', version: 1 });

        // Another sector is as good as missing, and nothing is created.
        const foreign = await patch(coordinator, `/api/company/sectors/${theirs.id}`, {
          enabled: false,
        });
        expect(foreign.statusCode).toBe(404);
        expect(await sectorRow(theirs.id)).toMatchObject({ enabled: true, version: 0 });
        const created = await coordinator.post('/api/company/sectors', { name: 'Novo' });
        expect(created.statusCode).toBe(403);
        expect(await harness.db.$count(sector)).toBe(2);
      });

      it('lists every sector but writes none without a sector of their own', async () => {
        const made = await insertSector(harness.db, harness.company.id, 'Setor');
        const drifter = await sectorManager(null);
        expect(
          (await drifter.get('/api/company/sectors')).json<SectorResponse[]>().map((r) => r.id),
        ).toStrictEqual([made.id]);
        const response = await patch(drifter, `/api/company/sectors/${made.id}`, {
          enabled: false,
        });
        expect(response.statusCode).toBe(404);
      });
    });
  });
});
