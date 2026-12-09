import { randomUUID } from 'node:crypto';

import { CSRF_HEADER_NAME } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { auditLog, employee } from '../src/db/schema';
import type { GovBrClient } from '../src/modules/auth/govbr';
import { SEEDED_ROLES, fromMask, toMask } from '../src/modules/permissions/permissions';
import { insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const CPF = '52998224725';
const OTHER_CPF = '39053344705';
const PASSWORD = 'a-long-staff-password';
const NEW_PASSWORD = 'another-long-password';
const LOGIN = '/api/auth/staff-login';
const CHANGE = '/api/auth/password';
const REFUSED = { message: 'Invalid CPF or password', fieldErrors: {} };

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
  start: () => Promise.reject(new Error('not used')),
  finish: () => Promise.reject(new Error('not used')),
};

/** Suites share Redis, and inject callers all share one IP, so counters are cleared per test. */
async function clearLoginCounters(harness: Harness) {
  const window = Math.floor(Date.now() / 1000 / 60);
  await harness.redis.del(
    [window - 1, window].map(
      (w) => `${harness.config.session.namespace}:rate:auth-login:127.0.0.1:${w}`,
    ),
  );
}

describe('staff password login', () => {
  let harness: Harness;
  const browsers: Browser[] = [];
  const browser = () => {
    const created = harness.browser();
    browsers.push(created);
    return created;
  };
  const withCsrf = async () => {
    const visitor = browser();
    await visitor.csrf();
    return visitor;
  };
  const signedIn = async (cpf = CPF, password = PASSWORD) => {
    const visitor = await withCsrf();
    const response = await visitor.post(LOGIN, { cpf, password });
    expect(response.statusCode).toBe(200);
    // Signing in rotates the session and its CSRF secret.
    await visitor.csrf();
    return visitor;
  };

  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
    await clearLoginCounters(harness);
  });
  afterEach(async () => {
    const ids = browsers.splice(0).flatMap((used) => used.sessionIds);
    if (ids.length > 0) {
      await harness.redis.del(ids.map((id) => harness.sessionKey(id)));
    }
  });
  afterAll(async () => {
    await harness.close();
  });

  it('signs in an enabled employee with their role, accepting a formatted CPF', async () => {
    await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'MANAGER',
      name: 'Gerente Teste',
      password: PASSWORD,
    });
    const visitor = await withCsrf();

    const response = await visitor.post(LOGIN, { cpf: '529.982.247-25', password: PASSWORD });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      name: 'Gerente Teste',
      kind: 'EMPLOYEE',
      role: { code: 'MANAGER' },
    });
    await visitor.csrf();
    const me = await visitor.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json<{ permissions: string[] }>().permissions).toStrictEqual(
      fromMask(toMask(SEEDED_ROLES.MANAGER.permissions)),
    );
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
      authenticated: true,
      staffSignIn: 'NONE',
    });
  });

  it('answers one 401 for every way a login can fail', async () => {
    await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'ADMIN',
      password: PASSWORD,
    });
    const disabled = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: OTHER_CPF,
      code: 'ADMIN',
      password: PASSWORD,
    });
    await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, disabled.id));
    const noPassword = '11144477735';
    await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: noPassword,
      code: 'ADMIN',
    });
    const elsewhere = await insertCompany(harness.db, 'other-company');
    const otherCompanyCpf = '12345678909';
    await insertEmployee(harness.db, {
      companyId: elsewhere.id,
      cpf: otherCompanyCpf,
      code: 'ADMIN',
      password: PASSWORD,
    });

    const attempts = [
      { cpf: CPF, password: 'not-the-password' },
      { cpf: OTHER_CPF, password: PASSWORD },
      { cpf: noPassword, password: PASSWORD },
      { cpf: otherCompanyCpf, password: PASSWORD },
      { cpf: '16899535009', password: PASSWORD },
    ];
    const bodies: unknown[] = [];
    for (const attempt of attempts) {
      const visitor = await withCsrf();
      const response = await visitor.post(LOGIN, attempt);
      expect(response.statusCode).toBe(401);
      bodies.push(response.json());
      expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
        authenticated: false,
      });
    }
    expect(bodies).toStrictEqual(attempts.map(() => REFUSED));
  });

  it('signs in only within the company the request names', async () => {
    const elsewhere = await insertCompany(harness.db, 'other-company');
    await insertEmployee(harness.db, {
      companyId: elsewhere.id,
      cpf: CPF,
      code: 'ADMIN',
      password: PASSWORD,
    });
    const visitor = await withCsrf();

    expect((await visitor.post(LOGIN, { cpf: CPF, password: PASSWORD })).statusCode).toBe(401);
    visitor.company = 'other-company';
    await visitor.csrf();
    expect((await visitor.post(LOGIN, { cpf: CPF, password: PASSWORD })).statusCode).toBe(200);
  });

  const registerConsumer = async () => {
    const visitor = await withCsrf();
    const response = await visitor.post('/api/auth/register', {
      name: 'Pessoa',
      email: 'person@example.com',
      password: PASSWORD,
    });
    expect(response.statusCode).toBe(201);
  };

  it('never signs a consumer in, whatever their password', async () => {
    await registerConsumer();
    const visitor = await withCsrf();

    expect((await visitor.post(LOGIN, { cpf: CPF, password: PASSWORD })).statusCode).toBe(401);
  });

  it('requires a CSRF token', async () => {
    await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'ADMIN',
      password: PASSWORD,
    });
    const visitor = await withCsrf();

    expect((await visitor.post(LOGIN, { cpf: CPF, password: PASSWORD }, false)).statusCode).toBe(
      403,
    );
    const forged = await visitor.send({
      method: 'POST',
      url: LOGIN,
      payload: { cpf: CPF, password: PASSWORD },
      headers: { [CSRF_HEADER_NAME]: randomUUID() },
    });
    expect(forged.statusCode).toBe(403);
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({ authenticated: false });
  });

  it('rejects a malformed CPF or a missing password before looking anything up', async () => {
    const visitor = await withCsrf();

    for (const cpf of ['123', '12345678901', 'abc', '']) {
      expect((await visitor.post(LOGIN, { cpf, password: PASSWORD })).statusCode).toBe(400);
    }
    expect((await visitor.post(LOGIN, { cpf: CPF })).statusCode).toBe(400);
    expect((await visitor.post(LOGIN, { cpf: CPF, password: '' })).statusCode).toBe(400);
  });

  describe('changing the password', () => {
    beforeEach(async () => {
      await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: CPF,
        code: 'MEDIATOR',
        password: PASSWORD,
      });
    });

    it('keeps this session, ends the others and replaces the password', async () => {
      const here = await signedIn();
      const elsewhere = await signedIn();

      const changed = await here.post(CHANGE, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
      });

      expect(changed.statusCode).toBe(204);
      expect((await here.get('/api/auth/me')).statusCode).toBe(200);
      expect((await elsewhere.get('/api/auth/me')).statusCode).toBe(401);
      const old = await withCsrf();
      expect((await old.post(LOGIN, { cpf: CPF, password: PASSWORD })).statusCode).toBe(401);
      await signedIn(CPF, NEW_PASSWORD);
    });

    it('refuses a wrong current password with 400 and changes nothing', async () => {
      const here = await signedIn();

      const refused = await here.post(CHANGE, {
        currentPassword: 'not-the-password',
        newPassword: NEW_PASSWORD,
      });

      expect(refused.statusCode).toBe(400);
      expect((await here.get('/api/auth/me')).statusCode).toBe(200);
      await signedIn();
    });

    it('refuses a short new password', async () => {
      const here = await signedIn();
      expect(
        (await here.post(CHANGE, { currentPassword: PASSWORD, newPassword: 'short' })).statusCode,
      ).toBe(400);
    });

    it('requires a signed-in caller and a CSRF token', async () => {
      const visitor = await withCsrf();
      const body = { currentPassword: PASSWORD, newPassword: NEW_PASSWORD };
      expect((await visitor.post(CHANGE, body)).statusCode).toBe(401);
      const here = await signedIn();
      expect((await here.post(CHANGE, body, false)).statusCode).toBe(403);
    });

    it('works for an identified consumer too, and not for an anonymous one', async () => {
      await registerConsumer();
      const consumer = await withCsrf();
      expect(
        (
          await consumer.post('/api/auth/login', {
            email: 'person@example.com',
            password: PASSWORD,
          })
        ).statusCode,
      ).toBe(200);
      await consumer.csrf();
      expect(
        (await consumer.post(CHANGE, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }))
          .statusCode,
      ).toBe(204);
      expect((await consumer.get('/api/auth/me')).statusCode).toBe(200);

      const anonymous = await withCsrf();
      expect((await anonymous.post('/api/auth/anonymous')).statusCode).toBe(201);
      await anonymous.csrf();
      expect(
        (await anonymous.post(CHANGE, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }))
          .statusCode,
      ).toBe(409);
    });
  });

  describe('an administrator setting a password', () => {
    const setPassword = (admin: Browser, id: string, body: object) =>
      admin.send(
        { method: 'PUT', url: `/api/admin/employees/${id}/password`, payload: body },
        true,
      );

    it('ends the employee’s sessions, lets the new password in and audits without it', async () => {
      await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: OTHER_CPF,
        code: 'ADMIN',
        password: PASSWORD,
      });
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: CPF,
        code: 'MEDIATOR',
        password: PASSWORD,
      });
      const admin = await signedIn(OTHER_CPF);
      const employeeSession = await signedIn(CPF);

      const response = await setPassword(admin, target.id, {
        password: NEW_PASSWORD,
        version: target.version,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ id: target.id, version: target.version + 1 });
      expect(JSON.stringify(response.json())).not.toContain(NEW_PASSWORD);
      expect((await employeeSession.get('/api/auth/me')).statusCode).toBe(401);
      expect((await admin.get('/api/auth/me')).statusCode).toBe(200);
      await signedIn(CPF, NEW_PASSWORD);

      const entries = await harness.db
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, 'EMPLOYEE_PASSWORD_SET'));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ targetId: target.id });
      expect(JSON.stringify(entries[0]!.metadata)).not.toContain(NEW_PASSWORD);
    });

    it('answers 409 on a stale version, 404 for an unknown id and 403 without the permission', async () => {
      await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: OTHER_CPF,
        code: 'ADMIN',
        password: PASSWORD,
      });
      const target = await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: CPF,
        code: 'MEDIATOR',
        password: PASSWORD,
      });
      const admin = await signedIn(OTHER_CPF);

      expect(
        (await setPassword(admin, target.id, { password: NEW_PASSWORD, version: 99 })).statusCode,
      ).toBe(409);
      expect((await setPassword(admin, randomUUID(), { password: NEW_PASSWORD })).statusCode).toBe(
        404,
      );

      const mediator = await signedIn(CPF);
      expect((await setPassword(mediator, target.id, { password: NEW_PASSWORD })).statusCode).toBe(
        403,
      );
    });
  });
});

describe('staff sign-in reported by the session', () => {
  it('reports GOVBR when a Gov.br client is configured, and keeps the password login', async () => {
    const harness = await startHarness({}, { govBr: fakeGovBr });
    try {
      await harness.reset();
      await clearLoginCounters(harness);
      await insertEmployee(harness.db, {
        companyId: harness.company.id,
        cpf: CPF,
        code: 'ADMIN',
        password: PASSWORD,
      });
      const visitor = harness.browser();
      await visitor.csrf();
      expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
        staffSignIn: 'GOVBR',
      });
      expect((await visitor.post(LOGIN, { cpf: CPF, password: PASSWORD })).statusCode).toBe(200);
    } finally {
      await harness.close();
    }
  });

  it('no longer has the simulated login', async () => {
    const harness = await startHarness();
    try {
      const visitor = harness.browser();
      await visitor.csrf();
      const absent = await visitor.post('/api/auth/simulated-staff-login', { cpf: CPF });
      const unknown = await visitor.post('/api/auth/nowhere', { cpf: CPF });
      expect(absent.statusCode).toBe(unknown.statusCode);
      expect(absent.json()).toStrictEqual(unknown.json());
    } finally {
      await harness.close();
    }
  });
});
