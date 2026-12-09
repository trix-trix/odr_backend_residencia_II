import { COMPANY_HEADER_NAME, type CompanyResponse } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { company, consumer, employee, role } from '../src/db/schema';
import type { GovBrClient } from '../src/modules/auth/govbr';
import { SEEDED_ROLES, seededMask } from '../src/modules/permissions/permissions';
import { insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const PASSWORD = 'a-long-test-password';
// Real check digits: signup validates them.
const CPF = '529.982.247-25';
const OTHER_CPF = '111.444.777-35';
const CNPJ = '11.222.333/0001-81';

const signup = (overrides: Record<string, unknown> = {}) => ({
  slug: 'acme',
  legalName: 'Acme Comércio Ltda',
  tradeName: 'Acme',
  cpfCnpj: CNPJ,
  admin: { name: 'Ana Admin', cpf: CPF, password: PASSWORD },
  ...overrides,
});

/** A Gov.br that authenticates whoever `identity` says, so the callback can run without the network. */
const identity = { subject: '52998224725', claims: { cpf: '52998224725' } };
const fakeGovBr: GovBrClient = {
  config: {
    issuer: 'https://gov.example',
    clientId: 'client',
    clientSecret: undefined,
    redirectUri: 'http://localhost/login/oauth2/code/govbr',
    scope: 'openid',
    cpfClaim: 'cpf',
    postLoginRedirect: 'https://app.example/',
  },
  start: () =>
    Promise.resolve({
      url: new URL('https://gov.example/authorize?state=s'),
      pending: { state: 's', nonce: 'n', codeVerifier: 'v' },
    }),
  finish: () => Promise.resolve(identity),
};

describe('companies', () => {
  let harness: Harness;
  const browsers: Browser[] = [];

  /** A browser that names no company, as the signup form's visitor does. */
  const visitor = (slug: string | null = null) => {
    const created = new Browser(harness.app, slug);
    browsers.push(created);
    return created;
  };

  const signedUp = async (overrides: Record<string, unknown> = {}) => {
    const browser = visitor();
    await browser.csrf();
    return { browser, response: await browser.post('/api/companies', signup(overrides)) };
  };

  beforeAll(async () => {
    harness = await startHarness({}, { govBr: fakeGovBr });
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterEach(async () => {
    const ids = browsers.splice(0).flatMap((used) => used.sessionIds);
    if (ids.length > 0) {
      await harness.redis.del(ids.map((id) => harness.sessionKey(id)));
    }
  });

  afterAll(async () => {
    await harness.reset();
    await harness.close();
  });

  describe('signup', () => {
    it('creates the company, its seeded roles and an administrator in one go', async () => {
      const { response } = await signedUp();

      expect(response.statusCode, response.body).toBe(201);
      const created = response.json<CompanyResponse>();
      expect(created).toMatchObject({
        slug: 'acme',
        legalName: 'Acme Comércio Ltda',
        tradeName: 'Acme',
        cpfCnpj: '11222333000181',
        enabled: true,
      });

      const roles = await harness.db.select().from(role).where(eq(role.companyId, created.id));
      expect(roles.map((row) => row.code).sort()).toStrictEqual(['ADMIN', 'MANAGER', 'MEDIATOR']);
      for (const row of roles) {
        const code = row.code!;
        expect(row.permissionMask, code).toBe(seededMask(code));
        expect(row.scope, code).toBe(SEEDED_ROLES[code].scope);
        expect(row.systemRole, code).toBe(true);
      }
      const staff = await harness.db
        .select()
        .from(employee)
        .where(eq(employee.companyId, created.id));
      expect(staff).toHaveLength(1);
      expect(staff[0]).toMatchObject({
        name: 'Ana Admin',
        cpf: '52998224725',
        govSub: null,
        enabled: true,
      });
      expect(staff[0]!.roleId).toBe(roles.find((row) => row.code === 'ADMIN')!.id);
      expect(staff[0]!.passwordHash).toMatch(/^\$argon2id\$/);

      // The administrator signs in with the CPF and password chosen at signup.
      const admin = visitor('acme');
      await admin.csrf();
      const login = await admin.post('/api/auth/staff-login', { cpf: CPF, password: PASSWORD });
      expect(login.statusCode, login.body).toBe(200);
      expect(login.json()).toMatchObject({ kind: 'EMPLOYEE', role: { code: 'ADMIN' } });
    });

    it('needs a CSRF token like every unsafe request', async () => {
      const browser = visitor();
      await browser.csrf();
      const refused = await browser.post('/api/companies', signup(), false);
      expect(refused.statusCode).toBe(403);
      expect(await harness.db.$count(company, eq(company.slug, 'acme'))).toBe(0);
    });

    it('answers 409 for a slug that is taken and creates nothing more', async () => {
      expect((await signedUp()).response.statusCode).toBe(201);
      const again = await signedUp({ admin: { name: 'Bia', cpf: OTHER_CPF, password: PASSWORD } });

      expect(again.response.statusCode).toBe(409);
      expect(await harness.db.$count(company, eq(company.slug, 'acme'))).toBe(1);
      expect(await harness.db.$count(employee)).toBe(1);
      expect(await harness.db.$count(role)).toBe(3 + 3); // The harness company's roles, then acme's.
    });

    it('lets another company use the same CPF or CNPJ, and be staff in both', async () => {
      const first = (await signedUp()).response.json<CompanyResponse>();
      const second = (await signedUp({ slug: 'acme-filial' })).response.json<CompanyResponse>();

      expect(second.cpfCnpj).toBe(first.cpfCnpj);
      const staff = await harness.db.select().from(employee).where(eq(employee.cpf, '52998224725'));
      expect(staff.map((row) => row.companyId).sort()).toStrictEqual([first.id, second.id].sort());
    });

    it('rejects an invalid CNPJ, CPF or slug field by field and saves nothing', async () => {
      const cases: [Record<string, unknown>, string][] = [
        [{ cpfCnpj: '11222333000182' }, 'cpfCnpj'],
        [{ cpfCnpj: '123' }, 'cpfCnpj'],
        [{ cpfCnpj: '00000000000000' }, 'cpfCnpj'],
        [{ admin: { name: 'Ana', cpf: '52998224726', password: PASSWORD } }, 'admin.cpf'],
        [{ admin: { name: 'Ana', cpf: CNPJ, password: PASSWORD } }, 'admin.cpf'],
        [{ admin: { name: 'Ana', cpf: CPF, password: 'short' } }, 'admin.password'],
        [{ admin: { name: 'Ana', cpf: CPF } }, 'admin.password'],
        [{ slug: 'Acme' }, 'slug'],
        [{ slug: 'a' }, 'slug'],
        [{ slug: '-acme' }, 'slug'],
        [{ slug: 'admin' }, 'slug'],
        [{ legalName: ' ' }, 'legalName'],
      ];
      for (const [overrides, field] of cases) {
        const { response } = await signedUp(overrides);
        expect(response.statusCode, JSON.stringify(overrides)).toBe(400);
        expect(Object.keys(response.json<{ fieldErrors: object }>().fieldErrors)).toContain(field);
      }
      expect(await harness.db.$count(company)).toBe(1); // The harness company.
    });

    it('accepts a CPF in place of a CNPJ for a person', async () => {
      const { response } = await signedUp({ cpfCnpj: OTHER_CPF });
      expect(response.statusCode, response.body).toBe(201);
      expect(response.json<CompanyResponse>().cpfCnpj).toBe('11144477735');
    });
  });

  describe('resolution', () => {
    it('answers 404 to a request that names no company, whatever the path', async () => {
      const anonymous = visitor();
      for (const url of ['/api/auth/me', '/api/auth/session', '/api/nowhere', '/api/admin/probe']) {
        const response = await anonymous.get(url);
        expect(response.statusCode, url).toBe(404);
        expect(response.json()).toStrictEqual({ message: 'Company not found', fieldErrors: {} });
      }
      expect((await anonymous.post('/api/auth/anonymous')).statusCode).toBe(404);
    });

    it('answers 404 to a malformed, unknown or disabled company', async () => {
      await insertCompany(harness.db, 'off-company');
      await harness.db
        .update(company)
        .set({ enabled: false })
        .where(eq(company.slug, 'off-company'));

      for (const slug of [
        'unknown-company',
        'Test-Company',
        'x',
        "'; drop table company;--",
        'off-company',
      ]) {
        const response = await visitor(slug).get('/api/auth/session');
        expect(response.statusCode, slug).toBe(404);
        expect(response.json<{ message: string }>().message).toBe('Company not found');
      }
      const repeated = await harness.app.inject({
        method: 'GET',
        url: '/api/auth/session',
        headers: { [COMPANY_HEADER_NAME]: 'test-company, other' },
      });
      expect(repeated.statusCode).toBe(404);
    });

    it('turns a visitor of a real company away with 401, not a map of paths', async () => {
      const anonymous = visitor('test-company');
      expect((await anonymous.get('/api/nowhere')).statusCode).toBe(401);
      expect((await anonymous.get('/api/auth/me')).statusCode).toBe(401);
      expect((await anonymous.get('/api/auth/session')).json()).toMatchObject({
        authenticated: false,
      });
    });

    it('names the company by slug and trade name in the session, and nothing else', async () => {
      const body = (await visitor('test-company').get('/api/auth/session')).json<{
        company: Record<string, unknown>;
      }>();
      expect(body.company).toStrictEqual({ slug: 'test-company', name: 'test-company' });
      expect(JSON.stringify(body)).not.toContain('Ltda');
      expect(JSON.stringify(body)).not.toContain('11222333000181');
    });

    it('checks the company before CSRF, and CSRF before authentication', async () => {
      const noCompany = visitor();
      await noCompany.csrf();
      expect((await noCompany.post('/api/auth/login', {}, false)).statusCode).toBe(404);

      const named = visitor('test-company');
      expect((await named.post('/api/auth/login', {}, false)).statusCode).toBe(403);
    });

    it('needs no company for health, the CSRF token or logging out', async () => {
      const anonymous = visitor();
      expect((await anonymous.get('/health')).statusCode).toBe(200);
      expect((await anonymous.get('/api/auth/csrf')).statusCode).toBe(200);
      await anonymous.csrf();
      expect((await anonymous.post('/api/auth/logout')).statusCode).toBe(204);
    });
  });

  describe('sessions', () => {
    it('is good for one company only, and survives a visit under another', async () => {
      await insertCompany(harness.db, 'other-company');
      const browser = visitor('test-company');
      await browser.csrf();
      expect((await browser.post('/api/auth/anonymous')).statusCode).toBe(201);
      expect((await browser.get('/api/auth/me')).statusCode).toBe(200);

      browser.company = 'other-company';
      expect((await browser.get('/api/auth/me')).statusCode).toBe(401);
      expect((await browser.get('/api/auth/session')).json()).toMatchObject({
        authenticated: false,
        account: null,
      });

      browser.company = 'test-company';
      expect((await browser.get('/api/auth/me')).statusCode).toBe(200);
    });

    it('keeps a staff session out of another company too', async () => {
      const other = await insertCompany(harness.db, 'other-company');
      const staff = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: '52998224725',
        code: 'ADMIN',
      });
      const browser = harness.browser();
      browsers.push(browser);
      expect((await browser.get(`/__test/sign-in/employee/${staff.id}`)).statusCode).toBe(204);
      expect((await browser.get('/api/admin/probe')).statusCode).toBe(200);

      browser.company = other.slug;
      expect((await browser.get('/api/admin/probe')).statusCode).toBe(401);
      // Nor can the harness route find the employee under the other company.
      expect((await browser.get(`/__test/sign-in/employee/${staff.id}`)).statusCode).toBe(404);
    });

    it('treats a session written without a company as signed out', async () => {
      const browser = harness.browser();
      browsers.push(browser);
      await browser.csrf();
      await browser.post('/api/auth/anonymous');
      const key = harness.sessionKey(browser.sessionId!);
      const stored = JSON.parse((await harness.redis.get(key))!) as {
        account: Record<string, unknown>;
      };
      delete stored.account['companyId'];
      await harness.redis.set(key, JSON.stringify(stored));

      expect((await browser.get('/api/auth/me')).statusCode).toBe(401);
    });
  });

  describe('accounts per company', () => {
    it('lets the same email register in two companies, each with its own account', async () => {
      const other = await insertCompany(harness.db, 'other-company');
      const register = async (slug: string) => {
        const browser = visitor(slug);
        await browser.csrf();
        return browser.post('/api/auth/register', {
          name: 'Consumer',
          email: 'same@example.com',
          password: PASSWORD,
        });
      };

      const first = await register('test-company');
      const second = await register('other-company');
      expect(first.statusCode).toBe(201);
      expect(second.statusCode).toBe(201);
      expect(first.json<{ id: string }>().id).not.toBe(second.json<{ id: string }>().id);
      const rows = await harness.db.select().from(consumer);
      expect(rows.map((row) => row.companyId).sort()).toStrictEqual(
        [harness.company.id, other.id].sort(),
      );
      expect((await register('test-company')).statusCode).toBe(409);
    });

    it('does not let a login or an access key cross into another company', async () => {
      await insertCompany(harness.db, 'other-company');
      const home = visitor('test-company');
      await home.csrf();
      await home.post('/api/auth/register', {
        name: 'Consumer',
        email: 'consumer@example.com',
        password: PASSWORD,
      });
      const minter = visitor('test-company');
      await minter.csrf();
      const { accessKey } = (await minter.post('/api/auth/anonymous')).json<{
        accessKey: string;
      }>();

      const away = visitor('other-company');
      await away.csrf();
      const password = await away.post('/api/auth/login', {
        email: 'consumer@example.com',
        password: PASSWORD,
      });
      expect(password.statusCode).toBe(401);
      expect(password.json<{ message: string }>().message).toBe('Invalid email or password');
      expect((await away.post('/api/auth/key', { key: accessKey })).statusCode).toBe(401);

      const back = visitor('test-company');
      await back.csrf();
      expect((await back.post('/api/auth/key', { key: accessKey })).statusCode).toBe(200);
    });
  });

  describe('Gov.br sign-in', () => {
    const start = (browser: Browser, query: string) =>
      browser.get(`/oauth2/authorization/govbr${query}`);
    const callback = (browser: Browser) => browser.get('/login/oauth2/code/govbr?code=abc&state=s');

    it('needs a company to begin, and refuses an unknown or disabled one', async () => {
      const browser = visitor();
      const missing = await start(browser, '');
      expect(missing.statusCode).toBe(400);
      expect(missing.json<{ fieldErrors: object }>().fieldErrors).toHaveProperty('company');
      expect((await start(browser, '?company=Nope')).statusCode).toBe(400);
      expect((await start(browser, '?company=nobody-here')).statusCode).toBe(404);

      await harness.db
        .update(company)
        .set({ enabled: false })
        .where(eq(company.slug, 'test-company'));
      expect((await start(browser, '?company=test-company')).statusCode).toBe(404);
    });

    it('signs staff in within the company the login began for', async () => {
      const acme = (await signedUp()).response.json<CompanyResponse>();
      await signedUp({
        slug: 'acme-two',
        admin: { name: 'Ana Dois', cpf: CPF, password: PASSWORD },
      });

      const browser = visitor();
      const redirect = await start(browser, '?company=acme');
      expect(redirect.statusCode).toBe(302);
      expect(redirect.headers['location']).toContain('https://gov.example/authorize');

      const done = await callback(browser);
      expect(done.statusCode, done.body).toBe(302);
      expect(done.headers['location']).toBe('https://app.example/e/acme/');

      browser.company = 'acme';
      const me = await browser.get('/api/auth/me');
      expect(me.statusCode).toBe(200);
      expect(me.json()).toMatchObject({ kind: 'EMPLOYEE', name: 'Ana Admin' });
      const [signedIn] = await harness.db
        .select()
        .from(employee)
        .where(eq(employee.companyId, acme.id));
      expect(signedIn!.govSub).toBe('52998224725');
      expect((await browser.get('/api/admin/probe')).statusCode).toBe(200);

      // The same person is a separate employee of the other company, bound there on its own.
      browser.company = 'acme-two';
      expect((await browser.get('/api/auth/me')).statusCode).toBe(401);
      const second = visitor();
      await start(second, '?company=acme-two');
      expect((await callback(second)).statusCode).toBe(302);
      second.company = 'acme-two';
      expect((await second.get('/api/auth/me')).json()).toMatchObject({ name: 'Ana Dois' });
    });

    it('refuses a citizen who is not staff of that company', async () => {
      await signedUp();
      const elsewhere = visitor();
      await start(elsewhere, '?company=test-company'); // The harness company has no staff.
      const refused = await callback(elsewhere);
      expect(refused.statusCode).toBe(401);
      expect(refused.json<{ message: string }>().message).toMatch(/not provisioned/);
      elsewhere.company = 'test-company';
      expect((await elsewhere.get('/api/auth/me')).statusCode).toBe(401);
    });

    it('refuses a callback with no login in progress', async () => {
      expect((await callback(visitor())).statusCode).toBe(401);
    });
  });
});
