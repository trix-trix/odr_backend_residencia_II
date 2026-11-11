import { randomUUID } from 'node:crypto';

import { CSRF_HEADER_NAME } from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { employee } from '../src/db/schema';
import type { GovBrClient } from '../src/modules/auth/govbr';
import { SEEDED_ROLES, fromMask, toMask } from '../src/modules/permissions/permissions';
import { insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const CPF = '52998224725';
const OTHER_CPF = '39053344705';
const LOGIN = '/api/auth/simulated-staff-login';
const REFUSED = {
  message: 'This CPF is not provisioned as staff for this company.',
  fieldErrors: {},
};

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

/** Suites share Redis, and inject callers all share one IP, so counters are cleared per suite. */
async function clearLoginCounters(harness: Harness) {
  const window = Math.floor(Date.now() / 1000 / 60);
  await harness.redis.del(
    [window - 1, window].map(
      (w) => `${harness.config.session.namespace}:rate:auth-login:127.0.0.1:${w}`,
    ),
  );
}

describe('simulated staff login', () => {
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

  beforeAll(async () => {
    harness = await startHarness({ STAFF_LOGIN_SIMULATION: 'true' });
    await clearLoginCounters(harness);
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
    await harness.close();
  });

  it('signs in an enabled employee with their role, accepting a formatted CPF', async () => {
    await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'MANAGER',
      name: 'Gerente Teste',
    });
    const visitor = await withCsrf();

    const response = await visitor.post(LOGIN, { cpf: '529.982.247-25' });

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
      staffSignIn: 'SIMULATED',
    });
  });

  it('does not bind or change the Gov.br subject', async () => {
    const unbound = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'MEDIATOR',
    });
    const bound = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: OTHER_CPF,
      code: 'MEDIATOR',
    });
    await harness.db
      .update(employee)
      .set({ govSub: 'someone-else' })
      .where(eq(employee.id, bound.id));

    for (const cpf of [CPF, OTHER_CPF]) {
      const visitor = await withCsrf();
      expect((await visitor.post(LOGIN, { cpf })).statusCode).toBe(200);
    }

    const [after] = await harness.db.select().from(employee).where(eq(employee.id, unbound.id));
    expect(after).toMatchObject({ govSub: null, version: unbound.version });
    const [afterBound] = await harness.db.select().from(employee).where(eq(employee.id, bound.id));
    expect(afterBound).toMatchObject({ govSub: 'someone-else' });
  });

  it('answers one 401 for an unknown CPF, a disabled employee and another company', async () => {
    const disabled = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: CPF,
      code: 'ADMIN',
    });
    await harness.db.update(employee).set({ enabled: false }).where(eq(employee.id, disabled.id));
    const elsewhere = await insertCompany(harness.db, 'other-company');
    await insertEmployee(harness.db, { companyId: elsewhere.id, cpf: OTHER_CPF, code: 'ADMIN' });

    const bodies: unknown[] = [];
    for (const cpf of [CPF, OTHER_CPF, '11144477735']) {
      const visitor = await withCsrf();
      const response = await visitor.post(LOGIN, { cpf });
      expect(response.statusCode).toBe(401);
      bodies.push(response.json());
      expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
        authenticated: false,
      });
    }
    expect(bodies).toStrictEqual([REFUSED, REFUSED, REFUSED]);
  });

  it('does not sign a company in through another company header', async () => {
    const elsewhere = await insertCompany(harness.db, 'other-company');
    await insertEmployee(harness.db, { companyId: elsewhere.id, cpf: CPF, code: 'ADMIN' });
    const visitor = await withCsrf();

    expect((await visitor.post(LOGIN, { cpf: CPF })).statusCode).toBe(401);
    visitor.company = 'other-company';
    await visitor.csrf();
    expect((await visitor.post(LOGIN, { cpf: CPF })).statusCode).toBe(200);
  });

  it('requires a CSRF token', async () => {
    await insertEmployee(harness.db, { companyId: harness.company.id, cpf: CPF, code: 'ADMIN' });
    const visitor = await withCsrf();

    expect((await visitor.post(LOGIN, { cpf: CPF }, false)).statusCode).toBe(403);
    const forged = await visitor.send({
      method: 'POST',
      url: LOGIN,
      payload: { cpf: CPF },
      headers: { [CSRF_HEADER_NAME]: randomUUID() },
    });
    expect(forged.statusCode).toBe(403);
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({ authenticated: false });
  });

  it('rejects a malformed or check-digit-invalid CPF before looking anything up', async () => {
    const visitor = await withCsrf();

    for (const cpf of ['123', '12345678901', 'abc', '']) {
      expect((await visitor.post(LOGIN, { cpf })).statusCode).toBe(400);
    }
    expect((await visitor.post(LOGIN, {})).statusCode).toBe(400);
  });
});

describe('simulated staff login switched off', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  afterAll(async () => {
    await harness.close();
  });

  it('has no route, and reports that staff cannot sign in', async () => {
    await insertEmployee(harness.db, { companyId: harness.company.id, cpf: CPF, code: 'ADMIN' });
    const visitor = harness.browser();
    await visitor.csrf();

    const absent = await visitor.post(LOGIN, { cpf: CPF });
    const unknown = await visitor.post('/api/auth/nowhere', { cpf: CPF });
    expect(absent.statusCode).toBe(unknown.statusCode);
    expect([401, 404]).toContain(absent.statusCode);
    expect(absent.json()).toStrictEqual(unknown.json());
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
      authenticated: false,
      staffSignIn: 'NONE',
    });
  });
});

describe('staff sign-in reported by the session', () => {
  it('lets Gov.br win over the simulation and installs no simulated route', async () => {
    const harness = await startHarness({ STAFF_LOGIN_SIMULATION: 'true' }, { govBr: fakeGovBr });
    try {
      const visitor = harness.browser();
      await visitor.csrf();
      expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
        staffSignIn: 'GOVBR',
      });
      const absent = await visitor.post(LOGIN, { cpf: CPF });
      const unknown = await visitor.post('/api/auth/nowhere', { cpf: CPF });
      expect(absent.statusCode).toBe(unknown.statusCode);
    } finally {
      await harness.close();
    }
  });

  it('reports GOVBR with Gov.br alone', async () => {
    const harness = await startHarness({}, { govBr: fakeGovBr });
    try {
      const visitor = harness.browser();
      expect((await visitor.get('/api/auth/session')).json()).toMatchObject({
        staffSignIn: 'GOVBR',
      });
    } finally {
      await harness.close();
    }
  });
});
