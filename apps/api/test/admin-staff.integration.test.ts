import { randomUUID } from 'node:crypto';

import {
  type AccountResponse,
  type EmployeePage,
  type EmployeeResponse,
  type RoleDetail,
  type RoleList,
  EmployeeResponse as EmployeeResponseSchema,
  Permission,
} from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { employee, role } from '../src/db/schema';
import { SEEDED_ROLES, fromMask, toMask } from '../src/modules/permissions/permissions';
import {
  patch,
  put,
  requestMeetingAConcurrentEdit,
  signInConsumer,
  signInEmployee,
  signInStaff,
  validCpf,
} from './support/admin';
import {
  insertCompany,
  insertEmployee,
  insertEmployeeWithRole,
  insertRole,
  insertSector,
  violatedConstraint,
} from './support/fixtures';
import { type Harness, startHarness } from './support/harness';

const INITIAL_PASSWORD = 'an-initial-staff-password';
const ADMIN_CPF = validCpf('111444777');
const NEW_CPF = validCpf('390533447');

describe('administration of staff and roles', () => {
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

  const roleIdOf = async (code: 'MEDIATOR' | 'MANAGER' | 'ADMIN', companyId = harness.company.id) =>
    (
      await harness.db
        .select()
        .from(role)
        .where(and(eq(role.companyId, companyId), eq(role.code, code)))
    )[0]!.id;
  const employeeRow = async (id: string) =>
    (await harness.db.select().from(employee).where(eq(employee.id, id)))[0]!;

  describe('access', () => {
    const routes = [
      ['GET', '/api/admin/employees', undefined],
      [
        'POST',
        '/api/admin/employees',
        {
          password: INITIAL_PASSWORD,
        },
      ],
      ['PATCH', `/api/admin/employees/${randomUUID()}`, { enabled: false }],
      ['GET', '/api/admin/roles', undefined],
      ['PATCH', `/api/admin/roles/${randomUUID()}`, { name: 'x' }],
      ['PUT', `/api/admin/roles/${randomUUID()}/permissions`, { permissions: [] }],
    ] as const;

    it('turns a visitor away with 401', async () => {
      const visitor = harness.browser();
      await visitor.csrf();
      for (const [method, url, payload] of routes) {
        const response = await visitor.send({ method, url, ...(payload ? { payload } : {}) }, true);
        expect(response.statusCode, `${method} ${url}`).toBe(401);
      }
    });

    it('turns away consumers and staff without INSTALLATION_CONFIGURE with 403', async () => {
      await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: ADMIN_CPF,
        code: 'ADMIN',
      });
      const callers = [
        await signInConsumer(harness),
        await signInStaff(harness, 'MEDIATOR', validCpf('222333444')),
        // Holds STAFF_VIEW, STAFF_MANAGE and STAFF_PERMISSIONS, none of which is enough here.
        await signInStaff(harness, 'MANAGER', validCpf('333444555')),
      ];
      for (const caller of callers) {
        for (const [method, url, payload] of routes) {
          const response = await caller.send(
            { method, url, ...(payload ? { payload } : {}) },
            true,
          );
          expect(response.statusCode, `${method} ${url}`).toBe(403);
        }
      }
    });

    it('refuses a write without the CSRF token before anything else', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const response = await admin.send({
        method: 'PATCH',
        url: `/api/admin/employees/${admin.id}`,
        payload: { name: 'Nova' },
      });
      expect(response.statusCode).toBe(403);
    });
  });

  describe('employees', () => {
    const patchOk = async (
      from: Awaited<ReturnType<typeof signInStaff>>,
      id: string,
      body: object,
    ) => {
      const response = await patch(from, `/api/admin/employees/${id}`, body);
      expect(response.statusCode, response.body).toBe(200);
      return response.json<EmployeeResponse>();
    };

    it('creates an employee who can then sign in with their role’s permissions', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const home = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const mediator = await roleIdOf('MEDIATOR');

      const created = await admin.post('/api/admin/employees', {
        password: INITIAL_PASSWORD,
        name: '  Ana Souza  ',
        cpf: NEW_CPF,
        email: 'Ana.Souza@Example.com',
        roleId: mediator,
        sectorId: home.id,
      });
      expect(created.statusCode, created.body).toBe(201);
      const body = EmployeeResponseSchema.parse(created.json());
      expect(body).toMatchObject({
        name: 'Ana Souza',
        email: 'ana.souza@example.com',
        roleId: mediator,
        roleName: 'Mediador',
        sectorId: home.id,
        sectorName: 'Atendimento',
        enabled: true,
      });
      // The CPF is accepted and stored, and never returned.
      expect(created.body).not.toContain(NEW_CPF);
      expect(Object.keys(body)).not.toContain('cpf');
      const stored = await employeeRow(body.id);
      expect(stored).toMatchObject({
        cpf: NEW_CPF,
        companyId: harness.company.id,
        version: 0,
        govSub: null,
      });
      // Only the Argon2id hash is stored, and the initial password signs the employee in.
      expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
      expect(created.body).not.toContain(INITIAL_PASSWORD);
      const byPassword = harness.browser();
      await byPassword.csrf();
      expect(
        (
          await byPassword.post('/api/auth/staff-login', {
            cpf: NEW_CPF,
            password: INITIAL_PASSWORD,
          })
        ).statusCode,
      ).toBe(200);

      const staff = await signInEmployee(harness, body.id);
      const me = (await staff.get('/api/auth/me')).json<AccountResponse>();
      expect(me).toMatchObject({ kind: 'EMPLOYEE', scope: 'SECTOR' });
      expect(me.role).toMatchObject({ code: 'MEDIATOR', name: 'Mediador' });
      expect(me.permissions).toStrictEqual([...SEEDED_ROLES.MEDIATOR.permissions]);
      expect(me.permissions).not.toContain('INSTALLATION_CONFIGURE');
      expect((await staff.get('/api/admin/employees')).statusCode).toBe(403);
    });

    it('creates an employee without email or sector', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const created = await admin.post('/api/admin/employees', {
        password: INITIAL_PASSWORD,
        name: 'Bia',
        cpf: NEW_CPF,
        roleId: await roleIdOf('MANAGER'),
      });
      expect(created.statusCode, created.body).toBe(201);
      expect(created.json()).toMatchObject({ email: null, sectorId: null, sectorName: null });
    });

    it('rejects invalid input with 400', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const roleId = await roleIdOf('MEDIATOR');
      const valid = { name: 'Ana', cpf: NEW_CPF, roleId, password: INITIAL_PASSWORD };
      const invalid: Record<string, object> = {
        'no name': { ...valid, name: '  ' },
        'wrong check digits': { ...valid, cpf: '12345678901' },
        'repeated digits': { ...valid, cpf: '11111111111' },
        'ten digits': { ...valid, cpf: NEW_CPF.slice(1) },
        formatted: { ...valid, cpf: '390.533.447-05' },
        'bad email': { ...valid, email: 'not-an-email' },
        'role not a uuid': { ...valid, roleId: 'mediator' },
        'no role': { name: 'Ana', cpf: NEW_CPF, password: INITIAL_PASSWORD },
        'no password': { name: 'Ana', cpf: NEW_CPF, roleId },
        'short password': { ...valid, password: 'too-short' },
      };
      for (const [label, payload] of Object.entries(invalid)) {
        const response = await admin.post('/api/admin/employees', payload);
        expect(response.statusCode, label).toBe(400);
      }
      const checkDigits = await admin.post('/api/admin/employees', invalid['wrong check digits']);
      expect(checkDigits.json<{ fieldErrors: object }>().fieldErrors).toHaveProperty('cpf');
      expect(await harness.db.$count(employee)).toBe(1);
    });

    it('answers 400 to a role or sector that is not in this company', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreignSector = await insertSector(harness.db, other.id, 'Alheio');
      const base = { name: 'Ana', cpf: NEW_CPF, password: INITIAL_PASSWORD };

      for (const roleId of [randomUUID(), await roleIdOf('MEDIATOR', other.id)]) {
        const response = await admin.post('/api/admin/employees', {
          ...base,
          roleId,
        });
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json<{ message: string }>().message).toBe('Role does not exist');
      }
      for (const sectorId of [randomUUID(), foreignSector.id]) {
        const response = await admin.post('/api/admin/employees', {
          ...base,
          roleId: await roleIdOf('MEDIATOR'),
          sectorId,
        });
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json<{ message: string }>().message).toBe('Sector does not exist');
      }
      expect(await harness.db.$count(employee)).toBe(1);
    });

    it('answers 409 to a CPF already staff here, and allows it in another company', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertEmployee(harness.db, { companyId: other.id, cpf: NEW_CPF, code: 'MEDIATOR' });
      const roleId = await roleIdOf('MEDIATOR');

      const first = await admin.post('/api/admin/employees', {
        password: INITIAL_PASSWORD,
        name: 'Ana',
        cpf: NEW_CPF,
        roleId,
      });
      expect(first.statusCode, first.body).toBe(201);
      const again = await admin.post('/api/admin/employees', {
        password: INITIAL_PASSWORD,
        name: 'Ana 2',
        cpf: NEW_CPF,
        roleId,
      });
      expect(again.statusCode).toBe(409);
      expect(again.json<{ message: string }>().message).toMatch(/CPF/);
      expect(await harness.db.$count(employee)).toBe(3);
    });

    it('lists the company’s employees, paged and filtered, in name order', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertEmployee(harness.db, {
        companyId: other.id,
        cpf: validCpf('555666777'),
        code: 'MEDIATOR',
        name: 'Alheia',
      });
      const north = await insertSector(harness.db, harness.company.id, 'Norte');
      const south = await insertSector(harness.db, harness.company.id, 'Sul');
      const mediator = await roleIdOf('MEDIATOR');
      const manager = await roleIdOf('MANAGER');
      const create = async (name: string, roleId: string, sectorId?: string, email?: string) =>
        (
          await admin.post('/api/admin/employees', {
            password: INITIAL_PASSWORD,
            name,
            cpf: validCpf(String(Math.floor(Math.random() * 900_000_000) + 100_000_000)),
            roleId,
            ...(sectorId ? { sectorId } : {}),
            ...(email ? { email } : {}),
          })
        ).json<EmployeeResponse>();
      const carla = await create('Carla', mediator, north.id, 'carla@example.com');
      const bruno = await create('Bruno', manager, south.id);
      await create('Davi 100%', mediator, south.id);
      await patchOk(admin, bruno.id, { enabled: false });

      const all = (await admin.get('/api/admin/employees')).json<EmployeePage>();
      expect(all.data.map((row) => row.name)).toStrictEqual([
        'Bruno',
        'Carla',
        'Davi 100%',
        'Staff ADMIN',
      ]);
      expect(all.data.map((row) => row.name)).not.toContain('Alheia');
      expect(all.pagination).toStrictEqual({ page: 1, pageSize: 20, total: 4, totalPages: 1 });

      const names = async (query: string) =>
        (await admin.get(`/api/admin/employees?${query}`))
          .json<EmployeePage>()
          .data.map((row) => row.name);
      expect(await names(`roleId=${manager}`)).toStrictEqual(['Bruno']);
      expect(await names(`sectorId=${north.id}`)).toStrictEqual(['Carla']);
      expect(await names('enabled=false')).toStrictEqual(['Bruno']);
      expect(await names('enabled=true')).toHaveLength(3);
      expect(await names('q=CARL')).toStrictEqual(['Carla']);
      expect(await names('q=example.com')).toStrictEqual(['Carla']);
      // A wildcard in the search is text, not a pattern.
      expect(await names('q=%25')).toStrictEqual(['Davi 100%']);
      expect(await names('q=_')).toStrictEqual([]);
      // The CPF is never searchable.
      expect(await names(`q=${ADMIN_CPF}`)).toStrictEqual([]);

      const second = (
        await admin.get('/api/admin/employees?page=2&pageSize=3')
      ).json<EmployeePage>();
      expect(second.data).toHaveLength(1);
      expect(second.pagination).toStrictEqual({ page: 2, pageSize: 3, total: 4, totalPages: 2 });
      expect(carla.roleName).toBe('Mediador');

      for (const bad of ['page=0', 'pageSize=101', 'enabled=maybe', 'roleId=x', 'q=']) {
        expect((await admin.get(`/api/admin/employees?${bad}`)).statusCode, bad).toBe(400);
      }
    });

    it('updates an employee and increments the version', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const home = await insertSector(harness.db, harness.company.id, 'Atendimento');
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: NEW_CPF,
        code: 'MEDIATOR',
      });

      const changed = await patchOk(admin, target.id, {
        name: 'Nome novo',
        email: 'NOVO@example.com',
        sectorId: home.id,
        roleId: await roleIdOf('MANAGER'),
      });
      expect(changed).toMatchObject({
        id: target.id,
        name: 'Nome novo',
        email: 'novo@example.com',
        sectorId: home.id,
        sectorName: 'Atendimento',
        roleName: 'Gerente',
      });
      expect(await employeeRow(target.id)).toMatchObject({ version: 1, cpf: NEW_CPF });

      const cleared = await patchOk(admin, target.id, {
        email: null,
        sectorId: null,
        enabled: false,
      });
      expect(cleared).toMatchObject({
        email: null,
        sectorId: null,
        sectorName: null,
        enabled: false,
      });
      expect(await employeeRow(target.id)).toMatchObject({ version: 2, enabled: false });
      // Untouched fields stay.
      expect(cleared.name).toBe('Nome novo');
    });

    it('rejects bad updates', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreignSector = await insertSector(harness.db, other.id, 'Alheio');
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: NEW_CPF,
        code: 'MEDIATOR',
      });
      const url = `/api/admin/employees/${target.id}`;
      for (const body of [{}, { name: '' }, { email: 'x' }, { roleId: 'x' }, { enabled: 'no' }]) {
        expect((await patch(admin, url, body)).statusCode, JSON.stringify(body)).toBe(400);
      }
      expect((await patch(admin, url, { roleId: randomUUID() })).statusCode).toBe(400);
      expect((await patch(admin, url, { sectorId: foreignSector.id })).statusCode).toBe(400);
      expect(
        (await patch(admin, '/api/admin/employees/not-a-uuid', { name: 'x' })).statusCode,
      ).toBe(400);
      expect(
        (await patch(admin, `/api/admin/employees/${randomUUID()}`, { name: 'x' })).statusCode,
      ).toBe(404);
      expect(await employeeRow(target.id)).toMatchObject({ version: 0, name: target.name });
    });

    it('answers 404 to an employee of another company and leaves it alone', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const stranger = await insertEmployee(harness.db, {
        companyId: other.id,
        cpf: NEW_CPF,
        code: 'MEDIATOR',
      });
      const response = await patch(admin, `/api/admin/employees/${stranger.id}`, {
        enabled: false,
      });
      expect(response.statusCode).toBe(404);
      expect(await employeeRow(stranger.id)).toMatchObject({ enabled: true, version: 0 });
    });

    it('answers 409 when the row changed after it was read', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: NEW_CPF,
        code: 'MEDIATOR',
      });
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx
            .update(employee)
            .set({ name: 'Edited elsewhere', version: 1 })
            .where(eq(employee.id, target.id)),
        () => patch(admin, `/api/admin/employees/${target.id}`, { name: 'Mine' }),
      );
      expect(response.statusCode, response.body).toBe(409);
      expect(await employeeRow(target.id)).toMatchObject({ name: 'Edited elsewhere', version: 1 });
    });

    it('answers 409 to a stale employee version and accepts the current one', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: NEW_CPF,
        code: 'MEDIATOR',
      });
      const url = `/api/admin/employees/${target.id}`;

      const stale = await patch(admin, url, { name: 'Atrasado', version: 5 });
      expect(stale.statusCode, stale.body).toBe(409);
      const current = await patch(admin, url, { name: 'Atual', version: 0 });
      expect(current.statusCode, current.body).toBe(200);
      expect(current.json()).toMatchObject({ name: 'Atual', version: 1 });
    });
  });

  describe('roles', () => {
    const customRole = () =>
      insertRole(harness.db, {
        companyId: harness.company.id,
        name: 'Ouvidor',
        permissions: ['TICKET_VIEW_ALL', 'REPORT_VIEW'],
      });

    it('lists the company’s roles with their catalogue fields', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      await insertRole(harness.db, { companyId: other.id, name: 'Alheio', permissions: [] });
      const custom = await customRole();

      const response = await admin.get('/api/admin/roles');
      expect(response.statusCode).toBe(200);
      const roles = response.json<RoleList>();
      expect(roles.map((row) => row.name)).toStrictEqual([
        'Administrador',
        'Gerente',
        'Mediador',
        'Ouvidor',
      ]);
      expect(roles.find((row) => row.code === 'ADMIN')).toMatchObject({
        systemRole: true,
        scope: 'INSTALLATION',
        permissions: [...Permission.options],
      });
      expect(roles.find((row) => row.id === custom.id)).toStrictEqual({
        id: custom.id,
        code: null,
        name: 'Ouvidor',
        description: null,
        scope: 'SECTOR',
        systemRole: false,
        permissions: ['TICKET_VIEW_ALL', 'REPORT_VIEW'],
        version: 0,
      });
      expect(JSON.stringify(roles)).not.toContain(other.id);
    });

    it('renames a role, keeping a seeded role’s code', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const mediator = await roleIdOf('MEDIATOR');
      const response = await patch(admin, `/api/admin/roles/${mediator}`, {
        name: 'Atendente',
        description: 'Quem atende',
        scope: 'INSTALLATION',
      });
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json<RoleDetail>()).toMatchObject({
        id: mediator,
        code: 'MEDIATOR',
        name: 'Atendente',
        description: 'Quem atende',
        scope: 'INSTALLATION',
        systemRole: true,
      });
      const [stored] = await harness.db.select().from(role).where(eq(role.id, mediator));
      expect(stored).toMatchObject({ code: 'MEDIATOR', systemRole: true, version: 1 });
      // The mask is untouched by this route.
      expect(fromMask(stored!.permissionMask)).toStrictEqual([
        ...SEEDED_ROLES.MEDIATOR.permissions,
      ]);

      const cleared = await patch(admin, `/api/admin/roles/${mediator}`, { description: null });
      expect(cleared.json<RoleDetail>().description).toBeNull();
    });

    it('rejects bad role edits', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreign = await insertRole(harness.db, {
        companyId: other.id,
        name: 'Alheio',
        permissions: [],
      });
      const custom = await customRole();
      const url = `/api/admin/roles/${custom.id}`;

      for (const body of [
        {},
        { name: ' ' },
        { scope: 'GALAXY' },
        { description: 'x'.repeat(256) },
      ]) {
        expect((await patch(admin, url, body)).statusCode, JSON.stringify(body)).toBe(400);
      }
      // A name taken by another role of this company, exactly as the database compares it.
      const taken = await patch(admin, url, { name: 'Mediador' });
      expect(taken.statusCode).toBe(409);
      // The same name in another company is not a clash.
      expect((await patch(admin, url, { name: 'Alheio' })).statusCode).toBe(200);
      expect(
        (await patch(admin, `/api/admin/roles/${foreign.id}`, { name: 'Invadido' })).statusCode,
      ).toBe(404);
      expect(
        (await patch(admin, `/api/admin/roles/${randomUUID()}`, { name: 'Nada' })).statusCode,
      ).toBe(404);
      const [untouched] = await harness.db.select().from(role).where(eq(role.id, foreign.id));
      expect(untouched).toMatchObject({ name: 'Alheio', version: 0 });
    });

    it('replaces a role’s permissions, converting names to bits', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const custom = await customRole();
      const holder = await insertEmployeeWithRole(harness.db, {
        companyId: harness.company.id,
        cpf: NEW_CPF,
        roleId: custom.id,
      });
      const url = `/api/admin/roles/${custom.id}/permissions`;

      const response = await put(admin, url, {
        permissions: ['REPORT_EXPORT', 'TICKET_RESPOND', 'REPORT_EXPORT', 'STAFF_VIEW'],
      });
      expect(response.statusCode, response.body).toBe(200);
      // Answered in the enum's order, duplicates folded.
      expect(response.json<RoleDetail>().permissions).toStrictEqual([
        'TICKET_RESPOND',
        'STAFF_VIEW',
        'REPORT_EXPORT',
      ]);
      const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
      expect(stored).toMatchObject({
        permissionMask: toMask(['TICKET_RESPOND', 'STAFF_VIEW', 'REPORT_EXPORT']),
        version: 1,
        name: 'Ouvidor',
      });

      // Staff who are signed in hold the new set from their next request.
      const staff = await signInEmployee(harness, holder.id);
      expect((await staff.get('/api/auth/me')).json<AccountResponse>().permissions).toStrictEqual([
        'TICKET_RESPOND',
        'STAFF_VIEW',
        'REPORT_EXPORT',
      ]);

      const emptied = await put(admin, url, { permissions: [] });
      expect(emptied.json<RoleDetail>().permissions).toStrictEqual([]);
    });

    it('keeps permission bits this build does not know', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const custom = await customRole();
      const future = 1n << 40n;
      await harness.db
        .update(role)
        .set({ permissionMask: toMask(['STAFF_VIEW']) | future })
        .where(eq(role.id, custom.id));
      const response = await put(admin, `/api/admin/roles/${custom.id}/permissions`, {
        permissions: ['REPORT_VIEW'],
      });
      expect(response.statusCode).toBe(200);
      const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
      expect(stored!.permissionMask).toBe(toMask(['REPORT_VIEW']) | future);
    });

    it('rejects bad permission sets and other companies’ roles', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const other = await insertCompany(harness.db, 'other-company');
      const foreign = await insertRole(harness.db, {
        companyId: other.id,
        name: 'Alheio',
        permissions: ['STAFF_VIEW'],
      });
      const custom = await customRole();
      for (const body of [{}, { permissions: ['FLY'] }, { permissions: 'STAFF_VIEW' }]) {
        const response = await put(admin, `/api/admin/roles/${custom.id}/permissions`, body);
        expect(response.statusCode, JSON.stringify(body)).toBe(400);
      }
      const invaded = await put(admin, `/api/admin/roles/${foreign.id}/permissions`, {
        permissions: [],
      });
      expect(invaded.statusCode).toBe(404);
      const [untouched] = await harness.db.select().from(role).where(eq(role.id, foreign.id));
      expect(untouched).toMatchObject({ permissionMask: toMask(['STAFF_VIEW']), version: 0 });
    });

    describe('INSTALLATION_CONFIGURE and the scope', () => {
      const message = /must have the INSTALLATION scope/;

      it('is refused on a role of another scope', async () => {
        const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
        const custom = await customRole();
        const manager = await roleIdOf('MANAGER');
        for (const id of [custom.id, manager]) {
          const response = await put(admin, `/api/admin/roles/${id}/permissions`, {
            permissions: ['REPORT_VIEW', 'INSTALLATION_CONFIGURE'],
          });
          expect(response.statusCode, response.body).toBe(409);
          expect(response.json<{ message: string }>().message).toMatch(message);
        }
        const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
        expect(stored).toMatchObject({
          permissionMask: toMask(['TICKET_VIEW_ALL', 'REPORT_VIEW']),
          version: 0,
        });
      });

      it('is allowed once the role covers the whole company', async () => {
        const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
        const custom = await customRole();
        const widened = await patch(admin, `/api/admin/roles/${custom.id}`, {
          scope: 'INSTALLATION',
        });
        expect(widened.statusCode, widened.body).toBe(200);
        const response = await put(admin, `/api/admin/roles/${custom.id}/permissions`, {
          permissions: ['INSTALLATION_CONFIGURE'],
        });
        expect(response.statusCode, response.body).toBe(200);
      });

      it('keeps the role from leaving the INSTALLATION scope', async () => {
        const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
        const adminRole = await roleIdOf('ADMIN');
        const configurer = await insertRole(harness.db, {
          companyId: harness.company.id,
          name: 'Configurador',
          permissions: ['INSTALLATION_CONFIGURE'],
          scope: 'INSTALLATION',
        });
        for (const id of [adminRole, configurer.id]) {
          for (const scope of ['SECTOR', 'FILIAL', 'SELF']) {
            const response = await patch(admin, `/api/admin/roles/${id}`, { scope });
            expect(response.statusCode, `${id} ${scope}`).toBe(409);
            expect(response.json<{ message: string }>().message).toMatch(message);
          }
          // Restating the scope, or renaming, is not a move.
          const same = await patch(admin, `/api/admin/roles/${id}`, { scope: 'INSTALLATION' });
          expect(same.statusCode, same.body).toBe(200);
        }
        const [stored] = await harness.db.select().from(role).where(eq(role.id, adminRole));
        expect(stored).toMatchObject({ scope: 'INSTALLATION', version: 1 });
        // A role without the bit narrows freely.
        const mediator = await patch(admin, `/api/admin/roles/${await roleIdOf('MEDIATOR')}`, {
          scope: 'SELF',
        });
        expect(mediator.statusCode, mediator.body).toBe(200);
      });

      it('is refused by the database whoever writes', async () => {
        const mask = toMask(['INSTALLATION_CONFIGURE']);
        const sectorRole = await customRole();
        await expect(
          violatedConstraint(
            harness.db.update(role).set({ permissionMask: mask }).where(eq(role.id, sectorRole.id)),
          ),
        ).resolves.toBe('role_configure_needs_installation_scope');
        const adminRole = await roleIdOf('ADMIN');
        await expect(
          violatedConstraint(
            harness.db.update(role).set({ scope: 'SECTOR' }).where(eq(role.id, adminRole)),
          ),
        ).resolves.toBe('role_configure_needs_installation_scope');
        await expect(
          violatedConstraint(
            insertRole(harness.db, {
              companyId: harness.company.id,
              name: 'Torto',
              permissions: ['INSTALLATION_CONFIGURE', 'REPORT_VIEW'],
              scope: 'FILIAL',
            }),
          ),
        ).resolves.toBe('role_configure_needs_installation_scope');
        // The seeded roles satisfy it, and a mask with other bits is fine at any scope.
        const seeded = (await harness.db.select().from(role)).filter((row) => row.systemRole);
        expect(seeded).toHaveLength(3);
        await insertRole(harness.db, {
          companyId: harness.company.id,
          name: 'Legítimo',
          permissions: ['STAFF_MANAGE'],
          scope: 'FILIAL',
        });
      });

      it('survives a permissions edit racing a scope change', async () => {
        for (let round = 0; round < 6; round++) {
          await harness.reset();
          const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
          const other = await signInStaff(harness, 'ADMIN', validCpf('777888999'));
          const custom = await insertRole(harness.db, {
            companyId: harness.company.id,
            name: 'Disputado',
            permissions: ['REPORT_VIEW'],
            scope: 'INSTALLATION',
          });
          const results = await Promise.all([
            put(admin, `/api/admin/roles/${custom.id}/permissions`, {
              permissions: ['INSTALLATION_CONFIGURE'],
            }),
            patch(other, `/api/admin/roles/${custom.id}`, { scope: 'SECTOR' }),
          ]);
          expect(
            results.map((response) => response.statusCode).sort(),
            `round ${round}`,
          ).toStrictEqual([200, 409]);
          const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
          const holds = (stored!.permissionMask & toMask(['INSTALLATION_CONFIGURE'])) !== 0n;
          expect(holds ? stored!.scope === 'INSTALLATION' : true).toBe(true);
        }
      });
    });

    it('answers 409 when the role changed after it was read', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const custom = await customRole();
      const response = await requestMeetingAConcurrentEdit(
        harness,
        (tx) =>
          tx
            .update(role)
            .set({ description: 'elsewhere', version: 1 })
            .where(eq(role.id, custom.id)),
        () =>
          put(admin, `/api/admin/roles/${custom.id}/permissions`, { permissions: ['STAFF_VIEW'] }),
      );
      expect(response.statusCode, response.body).toBe(409);
      const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
      expect(stored).toMatchObject({
        permissionMask: toMask(['TICKET_VIEW_ALL', 'REPORT_VIEW']),
        version: 1,
      });
    });

    it('answers 409 to a stale role version on either edit', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const custom = await customRole();

      const renamed = await patch(admin, `/api/admin/roles/${custom.id}`, {
        name: 'Renomeado',
        version: 0,
      });
      expect(renamed.statusCode, renamed.body).toBe(200);
      expect(renamed.json()).toMatchObject({ name: 'Renomeado', version: 1 });

      const stalePermissions = await put(admin, `/api/admin/roles/${custom.id}/permissions`, {
        permissions: ['STAFF_VIEW'],
        version: 0,
      });
      expect(stalePermissions.statusCode, stalePermissions.body).toBe(409);
      const staleRename = await patch(admin, `/api/admin/roles/${custom.id}`, {
        name: 'Outro',
        version: 0,
      });
      expect(staleRename.statusCode, staleRename.body).toBe(409);

      const [stored] = await harness.db.select().from(role).where(eq(role.id, custom.id));
      expect(stored).toMatchObject({ name: 'Renomeado', version: 1 });
    });
  });

  describe('the last administrator', () => {
    const SECOND_CPF = validCpf('777888999');
    const enabledAdmins = async () =>
      (await harness.db.select().from(employee)).filter((row) => row.enabled).length;

    it('cannot be disabled', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const refused = await patch(admin, `/api/admin/employees/${admin.id}`, { enabled: false });
      expect(refused.statusCode, refused.body).toBe(409);
      expect(refused.json<{ message: string }>().message).toMatch(/at least one/);
      expect(await employeeRow(admin.id!)).toMatchObject({ enabled: true, version: 0 });

      // With a second administrator the first can go, and then the second cannot.
      const second = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: SECOND_CPF,
        code: 'ADMIN',
      });
      const survivor = await signInEmployee(harness, second.id);
      expect(
        (await patch(admin, `/api/admin/employees/${admin.id}`, { enabled: false })).statusCode,
      ).toBe(200);
      // The first administrator's session ended with the account.
      const stranded = await patch(survivor, `/api/admin/employees/${second.id}`, {
        enabled: false,
      });
      expect(stranded.statusCode).toBe(409);
      expect(await employeeRow(second.id)).toMatchObject({ enabled: true });
    });

    it('does not count a disabled administrator', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const second = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: SECOND_CPF,
        code: 'ADMIN',
      });
      await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, second.id));
      const refused = await patch(admin, `/api/admin/employees/${admin.id}`, { enabled: false });
      expect(refused.statusCode).toBe(409);
      // Re-enabling is never refused.
      expect(
        (await patch(admin, `/api/admin/employees/${second.id}`, { enabled: true })).statusCode,
      ).toBe(200);
    });

    it('cannot be moved to a role without INSTALLATION_CONFIGURE', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const mediator = await roleIdOf('MEDIATOR');
      const refused = await patch(admin, `/api/admin/employees/${admin.id}`, { roleId: mediator });
      expect(refused.statusCode, refused.body).toBe(409);
      expect(await employeeRow(admin.id!)).toMatchObject({
        roleId: await roleIdOf('ADMIN'),
        version: 0,
      });

      // Another role that holds the permission is fine.
      const configurer = await insertRole(harness.db, {
        companyId: harness.company.id,
        name: 'Configurador',
        permissions: ['INSTALLATION_CONFIGURE'],
        scope: 'INSTALLATION',
      });
      expect(
        (await patch(admin, `/api/admin/employees/${admin.id}`, { roleId: configurer.id }))
          .statusCode,
      ).toBe(200);
      expect(
        (await patch(admin, `/api/admin/employees/${admin.id}`, { roleId: mediator })).statusCode,
      ).toBe(409);
    });

    it('cannot lose its permission when a role is edited', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const adminRole = await roleIdOf('ADMIN');
      const without = Permission.options.filter((name) => name !== 'INSTALLATION_CONFIGURE');
      const url = `/api/admin/roles/${adminRole}/permissions`;
      const refused = await put(admin, url, { permissions: without });
      expect(refused.statusCode, refused.body).toBe(409);
      const [stored] = await harness.db.select().from(role).where(eq(role.id, adminRole));
      expect(stored).toMatchObject({ permissionMask: toMask(Permission.options), version: 0 });

      // A second role carrying it, held by an enabled employee, lets this one change.
      const configurer = await insertRole(harness.db, {
        companyId: harness.company.id,
        name: 'Configurador',
        permissions: ['INSTALLATION_CONFIGURE'],
        scope: 'INSTALLATION',
      });
      const holder = await insertEmployeeWithRole(harness.db, {
        companyId: harness.company.id,
        cpf: SECOND_CPF,
        roleId: configurer.id,
      });
      const keeper = await signInEmployee(harness, holder.id);
      expect((await put(admin, url, { permissions: without })).statusCode).toBe(200);
      // The first administrator now lacks the permission; the other one carries on.
      const strip = await put(keeper, `/api/admin/roles/${configurer.id}/permissions`, {
        permissions: [],
      });
      expect(strip.statusCode).toBe(409);
      // Keeping the permission while changing others is always allowed.
      expect(
        (
          await put(keeper, `/api/admin/roles/${configurer.id}/permissions`, {
            permissions: ['INSTALLATION_CONFIGURE', 'REPORT_VIEW'],
          })
        ).statusCode,
      ).toBe(200);
      // And so is a role that nobody holds.
      expect(await enabledAdmins()).toBe(2);
    });

    it('survives two requests each removing a different one of the last two', async () => {
      for (let round = 0; round < 6; round++) {
        await harness.reset();
        const first = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
        const secondEmployee = await insertEmployee(harness.db, {
          companyId: harness.company.id,
          cpf: SECOND_CPF,
          code: 'ADMIN',
        });
        const second = await signInEmployee(harness, secondEmployee.id);

        const results = await Promise.all([
          patch(first, `/api/admin/employees/${secondEmployee.id}`, { enabled: false }),
          patch(second, `/api/admin/employees/${first.id}`, { enabled: false }),
        ]);
        // 401 is valid too: the loser can be disabled before its request is authenticated.
        expect(
          [
            [200, 409],
            [200, 401],
          ],
          `round ${round}`,
        ).toContainEqual(results.map((response) => response.statusCode).sort());
        expect(await enabledAdmins()).toBe(1);
      }
    });

    it('survives two requests each stripping a different role of the last two holders', async () => {
      for (let round = 0; round < 6; round++) {
        await harness.reset();
        const first = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
        const configurer = await insertRole(harness.db, {
          companyId: harness.company.id,
          name: 'Configurador',
          permissions: ['INSTALLATION_CONFIGURE'],
          scope: 'INSTALLATION',
        });
        const holder = await insertEmployeeWithRole(harness.db, {
          companyId: harness.company.id,
          cpf: SECOND_CPF,
          roleId: configurer.id,
        });
        const second = await signInEmployee(harness, holder.id);
        const adminRole = await roleIdOf('ADMIN');

        const results = await Promise.all([
          put(first, `/api/admin/roles/${configurer.id}/permissions`, { permissions: [] }),
          put(second, `/api/admin/roles/${adminRole}/permissions`, { permissions: [] }),
        ]);
        // 403 is valid too: the loser can lose its permission before it reaches the lock.
        expect(
          [
            [200, 403],
            [200, 409],
          ],
          `round ${round}`,
        ).toContainEqual(results.map((response) => response.statusCode).sort());
        const holders = (await harness.db.select().from(role)).filter(
          (row) => (row.permissionMask & toMask(['INSTALLATION_CONFIGURE'])) !== 0n,
        );
        expect(holders).toHaveLength(1);
      }
    });
  });
});
