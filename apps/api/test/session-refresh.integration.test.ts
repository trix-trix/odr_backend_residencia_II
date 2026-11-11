import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { consumer, employee, role } from '../src/db/schema';
import { patch, put, signInConsumer, signInEmployee, signInStaff, validCpf } from './support/admin';
import {
  insertCompany,
  insertEmployee,
  insertEmployeeWithRole,
  insertRole,
  insertSector,
} from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

const ADMIN_CPF = validCpf('111444777');
const HOLDER_CPF = validCpf('222333444');

/** A signed-in staff account is re-read from the database on every request. */
describe('sessions follow the account', () => {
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

  const me = async (from: Browser) => (await from.get('/api/auth/me')).json<AccountResponse>();
  const stored = async (from: Browser) => harness.redis.get(harness.sessionKey(from.sessionId!));
  const roleId = async (code: 'MEDIATOR' | 'MANAGER' | 'ADMIN', companyId = harness.company.id) =>
    (
      await harness.db
        .select()
        .from(role)
        .where(and(eq(role.companyId, companyId), eq(role.code, code)))
    )[0]!.id;

  /** An employee of a custom role, signed in; the role is changed through the API afterwards. */
  async function holderOf(
    permissions: Parameters<typeof insertRole>[1]['permissions'],
    scope: 'SECTOR' | 'INSTALLATION',
    sectorId: string | null = null,
  ) {
    const custom = await insertRole(harness.db, {
      companyId: harness.company.id,
      name: 'Customizado',
      permissions,
      scope,
    });
    const holder = await insertEmployeeWithRole(harness.db, {
      companyId: harness.company.id,
      cpf: HOLDER_CPF,
      roleId: custom.id,
      sectorId,
    });
    return { custom, holder, browser: await signInEmployee(harness, holder.id) };
  }

  describe('a disabled employee', () => {
    it('is signed out on the next request, and their session is gone', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const victim = await signInStaff(harness, 'ADMIN', validCpf('333444555'));
      expect((await victim.get('/api/admin/employees')).statusCode).toBe(200);
      const key = harness.sessionKey(victim.sessionId!);
      expect(await harness.redis.get(key)).not.toBeNull();

      const disabled = await patch(admin, `/api/admin/employees/${victim.id}`, { enabled: false });
      expect(disabled.statusCode, disabled.body).toBe(200);

      const response = await victim.get('/api/admin/employees');
      expect(response.statusCode).toBe(401);
      expect(response.json<{ message: string }>().message).toBe('Authentication required');
      expect(await harness.redis.get(key)).toBeNull();
      // The browser was told to drop the cookie, and nothing it holds works any more.
      expect(victim.cookie).toBeUndefined();
      expect((await victim.get('/api/auth/me')).statusCode).toBe(401);
    });

    it('cannot re-enable themselves', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const victim = await signInStaff(harness, 'ADMIN', validCpf('333444555'));
      await patch(admin, `/api/admin/employees/${victim.id}`, { enabled: false });

      const attempt = await patch(victim, `/api/admin/employees/${victim.id}`, { enabled: true });
      expect(attempt.statusCode, attempt.body).toBe(401);
      const [row] = await harness.db.select().from(employee).where(eq(employee.id, victim.id!));
      expect(row).toMatchObject({ enabled: false, version: 1 });
    });

    it('is reported as signed out by /api/auth/session and /api/auth/me', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      expect((await staff.get('/api/auth/session')).json<AuthSessionResponse>().authenticated).toBe(
        true,
      );
      await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, staff.id!));

      const session = (await staff.get('/api/auth/session')).json<AuthSessionResponse>();
      expect(session).toStrictEqual({
        authenticated: false,
        account: null,
        company: { slug: 'test-company', name: 'test-company' },
        staffSignIn: 'NONE',
      });
      expect((await staff.get('/api/auth/me')).statusCode).toBe(401);
    });

    it('is signed out as well when the row is deleted', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      await harness.db.delete(employee).where(eq(employee.id, staff.id!));
      expect((await staff.get('/api/auth/me')).statusCode).toBe(401);
    });

    it('can still sign in as someone else on the same browser', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, staff.id!));

      // A route that needs a session of its own (a login) works after the stale one is dropped.
      const created = await staff.post('/api/auth/anonymous');
      expect(created.statusCode, created.body).toBe(201);
      expect((await me(staff)).kind).toBe('CONSUMER');
    });

    it('can still reach the routes that need no company', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, staff.id!));
      const noCompany = harness.browser();
      noCompany.cookie = staff.cookie;
      noCompany.csrfToken = staff.csrfToken;
      noCompany.company = null;

      expect((await noCompany.get('/api/auth/csrf')).statusCode).toBe(200);
      expect((await noCompany.post('/api/auth/logout')).statusCode).toBe(204);
      expect((await harness.app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    });

    it('is refused on a write without the CSRF token before anything else', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const victim = await signInStaff(harness, 'ADMIN', validCpf('333444555'));
      await patch(admin, `/api/admin/employees/${victim.id}`, { enabled: false });
      const response = await victim.send({
        method: 'PATCH',
        url: `/api/admin/employees/${victim.id}`,
        payload: { enabled: true },
      });
      expect(response.statusCode).toBe(403);
    });
  });

  describe('a role', () => {
    it('gives its holders a permission added to it from their next request', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const { custom, browser } = await holderOf([], 'INSTALLATION');
      expect((await me(browser)).permissions).toStrictEqual([]);
      expect((await browser.get('/api/admin/employees')).statusCode).toBe(403);

      const granted = await put(admin, `/api/admin/roles/${custom.id}/permissions`, {
        permissions: ['INSTALLATION_CONFIGURE', 'REPORT_VIEW'],
      });
      expect(granted.statusCode, granted.body).toBe(200);

      expect((await browser.get('/api/admin/employees')).statusCode).toBe(200);
      expect((await me(browser)).permissions).toStrictEqual([
        'INSTALLATION_CONFIGURE',
        'REPORT_VIEW',
      ]);
    });

    it('takes a permission away from its holders from their next request', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const { custom, browser } = await holderOf(['INSTALLATION_CONFIGURE'], 'INSTALLATION');
      expect((await browser.get('/api/admin/employees')).statusCode).toBe(200);

      const cut = await put(admin, `/api/admin/roles/${custom.id}/permissions`, {
        permissions: ['REPORT_VIEW'],
      });
      expect(cut.statusCode, cut.body).toBe(200);

      expect((await browser.get('/api/admin/employees')).statusCode).toBe(403);
      expect((await me(browser)).permissions).toStrictEqual(['REPORT_VIEW']);
    });

    it('moves a holder to the permissions of their new role', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const { holder, browser } = await holderOf(['INSTALLATION_CONFIGURE'], 'INSTALLATION');
      const moved = await patch(admin, `/api/admin/employees/${holder.id}`, {
        roleId: await roleId('MEDIATOR'),
      });
      expect(moved.statusCode, moved.body).toBe(200);

      expect((await browser.get('/api/admin/employees')).statusCode).toBe(403);
      const account = await me(browser);
      expect(account.role).toMatchObject({ code: 'MEDIATOR', name: 'Mediador' });
      expect(account.scope).toBe('SECTOR');
    });

    it('reflects a rename and a scope change', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const { custom, browser } = await holderOf(['SECTOR_MANAGE'], 'INSTALLATION');
      const created = await browser.post('/api/company/sectors', { name: 'Novo' });
      expect(created.statusCode, created.body).toBe(201);

      const changed = await patch(admin, `/api/admin/roles/${custom.id}`, {
        name: 'Renomeado',
        scope: 'SECTOR',
      });
      expect(changed.statusCode, changed.body).toBe(200);

      expect(await me(browser)).toMatchObject({
        scope: 'SECTOR',
        role: { id: custom.id, name: 'Renomeado', scope: 'SECTOR' },
      });
      // With the narrower scope the holder no longer creates sectors.
      expect((await browser.post('/api/company/sectors', { name: 'Outro' })).statusCode).toBe(403);
    });
  });

  describe('an employee’s sector', () => {
    it('is the one they have now, not the one at login', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const first = await insertSector(harness.db, harness.company.id, 'Primeiro');
      const second = await insertSector(harness.db, harness.company.id, 'Segundo');
      const { holder, browser } = await holderOf(['SECTOR_MANAGE'], 'SECTOR', first.id);
      const rename = (id: string, name: string) =>
        patch(browser, `/api/company/sectors/${id}`, { name });
      expect((await rename(first.id, 'Primeiro 2')).statusCode).toBe(200);
      expect((await rename(second.id, 'Segundo 2')).statusCode).toBe(404);

      const moved = await patch(admin, `/api/admin/employees/${holder.id}`, {
        sectorId: second.id,
      });
      expect(moved.statusCode, moved.body).toBe(200);

      expect((await rename(first.id, 'Primeiro 3')).statusCode).toBe(404);
      expect((await rename(second.id, 'Segundo 3')).statusCode).toBe(200);
    });

    it('is followed by the name too', async () => {
      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const { holder, browser } = await holderOf([], 'SECTOR');
      await patch(admin, `/api/admin/employees/${holder.id}`, { name: 'Nome Novo' });
      expect((await me(browser)).name).toBe('Nome Novo');
    });
  });

  describe('everyone else', () => {
    it('leaves another company’s staff signed in', async () => {
      const other = await insertCompany(harness.db, 'other-company');
      const stranger = await insertEmployee(harness.db, {
        companyId: other.id,
        cpf: validCpf('555666777'),
        code: 'ADMIN',
      });
      const outsider = harness.browser();
      outsider.company = 'other-company';
      expect((await outsider.get(`/__test/sign-in/employee/${stranger.id}`)).statusCode).toBe(204);
      await outsider.csrf();

      const admin = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      const victim = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      await patch(admin, `/api/admin/employees/${victim.id}`, { enabled: false });
      await put(admin, `/api/admin/roles/${await roleId('ADMIN')}/permissions`, {
        permissions: ['STAFF_VIEW'],
      });

      expect((await outsider.get('/api/admin/employees')).statusCode).toBe(200);
      expect((await outsider.get('/api/auth/me')).statusCode).toBe(200);
    });

    it('still counts a session as signed out under another company’s header', async () => {
      const other = await insertCompany(harness.db, 'other-company');
      const staff = await signInStaff(harness, 'ADMIN', ADMIN_CPF);
      staff.company = other.slug;
      expect((await staff.get('/api/auth/me')).statusCode).toBe(401);
      // The session was issued for the first company and is still good there.
      staff.company = harness.company.slug;
      expect((await staff.get('/api/auth/me')).statusCode).toBe(200);
    });

    it('leaves consumers signed in, reading what the row holds', async () => {
      const visitor = await signInConsumer(harness);
      const key = await stored(visitor);
      expect((await me(visitor)).kind).toBe('CONSUMER');
      await put(
        await signInStaff(harness, 'ADMIN', ADMIN_CPF),
        `/api/admin/roles/${await roleId('MEDIATOR')}/permissions`,
        { permissions: [] },
      );
      expect((await me(visitor)).permissions).toContain('TICKET_SUBMIT');
      expect(key).not.toBeNull();
    });

    it('signs a disabled consumer out and removes their session', async () => {
      const visitor = await signInConsumer(harness);
      await harness.db.update(consumer).set({ enabled: false });
      expect((await visitor.get('/api/auth/me')).statusCode).toBe(401);
      expect(await stored(visitor)).toBeNull();
    });
  });

  describe('the stored principal', () => {
    it('holds no CPF', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      const principal = await stored(staff);
      expect(principal).not.toBeNull();
      expect(principal).not.toContain(HOLDER_CPF);
      expect(principal).toContain('"kind":"EMPLOYEE"');
    });

    it('drops the CPF an older session still holds on its next request', async () => {
      const staff = await signInStaff(harness, 'MEDIATOR', HOLDER_CPF);
      const key = harness.sessionKey(staff.sessionId!);
      const session = JSON.parse((await harness.redis.get(key))!) as {
        account: Record<string, unknown>;
      };
      session.account['cpf'] = HOLDER_CPF;
      await harness.redis.set(key, JSON.stringify(session));

      expect((await staff.get('/api/auth/me')).statusCode).toBe(200);
      expect(await harness.redis.get(key)).not.toContain(HOLDER_CPF);
    });
  });
});
