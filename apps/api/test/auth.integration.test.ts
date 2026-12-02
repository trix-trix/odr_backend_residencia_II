import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { withCompany } from '../src/db';
import { consumer, employee } from '../src/db/schema';
import { parseAccessKey } from '../src/modules/auth/access-key';
import { registerAnonymous, registerConsumer } from '../src/modules/auth/accounts';
import { verifyPassword } from '../src/modules/auth/password';
import { resolveGovLogin } from '../src/modules/auth/staff';
import { insertEmployee } from './support/fixtures';
import { Browser, type Harness, clearDatabase, startHarness } from './support/harness';

const PASSWORD = 'a-long-test-password';

/**
 * The auth contract over real PostgreSQL and real Redis sessions, carried
 * between requests by cookie with no mocked logins. Staff cannot reach Gov.br
 * here, so they sign in through the harness route that establishes the same
 * session the Gov.br callback does.
 */
describe('authentication', () => {
  let harness: Harness;
  const browsers: Browser[] = [];

  const browser = () => {
    const created = harness.browser();
    browsers.push(created);
    return created;
  };

  const login = (signingIn: Browser, email: string, password: string) =>
    signingIn.post('/api/auth/login', { email, password });

  const staffBrowser = async (code: 'ADMIN' | 'MEDIATOR', cpf: string) => {
    const staff = await insertEmployee(harness.db, { companyId: harness.company.id, cpf, code });
    const signedIn = browser();
    expect((await signedIn.get(`/__test/sign-in/employee/${staff.id}`)).statusCode).toBe(204);
    return signedIn;
  };

  beforeAll(async () => {
    harness = await startHarness();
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
    await clearDatabase(harness.db);
    await harness.close();
  });

  it('gives a visitor no account, no session and no protected route', async () => {
    const visitor = browser();
    const session = await visitor.get('/api/auth/session');
    expect(session.statusCode).toBe(200);
    expect(session.json()).toStrictEqual({
      authenticated: false,
      account: null,
      company: { slug: 'test-company', name: 'test-company' },
      staffSignIn: 'NONE',
    });
    expect(visitor.cookie).toBeUndefined();

    const me = await visitor.get('/api/auth/me');
    expect(me.statusCode).toBe(401);
    expect(me.json()).toStrictEqual({ message: 'Authentication required', fieldErrors: {} });
    expect((await visitor.get('/api/admin/probe')).statusCode).toBe(401);
    // An unknown path does not reveal that it is unknown.
    expect((await visitor.get('/api/nowhere')).statusCode).toBe(401);
    expect(await harness.db.$count(consumer)).toBe(0);
  });

  it('requires CSRF even for public login and registration', async () => {
    const visitor = browser();
    const refused = await visitor.post(
      '/api/auth/login',
      { email: 'consumer@example.com', password: PASSWORD },
      false,
    );
    expect(refused.statusCode).toBe(403);
    expect(refused.json<{ message: string }>().message).toBe('Access denied');
    expect(
      (
        await visitor.post(
          '/api/auth/register',
          { name: 'C', email: 'c@example.com', password: PASSWORD },
          false,
        )
      ).statusCode,
    ).toBe(403);

    const response = await visitor.send({ method: 'GET', url: '/api/auth/csrf' });
    const issued = response.cookies.find((cookie) => cookie.name === 'SESSION');
    expect(response.json<{ headerName: string }>().headerName).toBe('X-CSRF-TOKEN');
    expect(issued?.httpOnly).toBe(true);
    expect(issued?.sameSite).toBe('Lax');
    expect(issued?.secure).toBeFalsy(); // The test configuration only.
    expect(await harness.redis.exists(harness.sessionKey(visitor.sessionId!))).toBe(1);

    visitor.csrfToken = 'invalid';
    expect(
      (await visitor.post('/api/auth/login', { email: 'consumer@example.com', password: PASSWORD }))
        .statusCode,
    ).toBe(403);
  });

  it('stores only a hashed password and lets no one choose a privileged role', async () => {
    const visitor = browser();
    await visitor.csrf();
    const registered = await visitor.post('/api/auth/register', {
      name: ' Consumer ',
      email: ' CONSUMER@example.com ',
      password: PASSWORD,
      role: 'ADMIN',
    });

    expect(registered.statusCode).toBe(201);
    const account = registered.json<Record<string, unknown>>();
    expect(account).toMatchObject({
      name: 'Consumer',
      email: 'consumer@example.com',
      kind: 'CONSUMER',
      anonymous: false,
      scope: 'SELF',
      role: null,
    });
    expect(account['permissions']).toContain('TICKET_SUBMIT');
    expect(account['permissions']).not.toContain('STAFF_MANAGE');
    expect(account).not.toHaveProperty('password');
    expect(account).not.toHaveProperty('passwordHash');

    const [persisted] = await harness.db
      .select()
      .from(consumer)
      .where(eq(consumer.email, 'consumer@example.com'));
    expect(persisted!.passwordHash).not.toBe(PASSWORD);
    expect(persisted!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(PASSWORD, persisted!.passwordHash)).toBe(true);
    expect(persisted!.version).toBe(0);

    // Registering does not sign in.
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({ authenticated: false });
    const duplicate = await visitor.post('/api/auth/register', {
      name: 'Another',
      email: 'Consumer@Example.COM',
      password: PASSWORD,
    });
    expect(duplicate.statusCode).toBe(409);
    expect(await harness.db.$count(consumer)).toBe(1);
  });

  it('reports invalid registrations field by field and saves nothing', async () => {
    const visitor = browser();
    await visitor.csrf();
    const response = await visitor.post('/api/auth/register', {
      name: ' ',
      email: 'invalid-email',
      password: 'short',
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ message: string; fieldErrors: Record<string, string> }>();
    expect(body.message).toBe('Request validation failed');
    expect(Object.keys(body.fieldErrors).sort()).toStrictEqual(['email', 'name', 'password']);
    expect(await harness.db.$count(consumer)).toBe(0);
  });

  it('rotates the session and CSRF token at login and keeps no credential in Redis', async () => {
    const registered = await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const visitor = browser();
    await visitor.csrf();
    const beforeLogin = visitor.sessionId!;
    const staleToken = visitor.csrfToken;

    const signedIn = await login(visitor, 'CONSUMER@example.com', PASSWORD);
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.json<{ id: string }>().id).toBe(registered.id);

    expect(visitor.sessionId).not.toBe(beforeLogin);
    expect(await harness.redis.exists(harness.sessionKey(beforeLogin))).toBe(0);
    const key = harness.sessionKey(visitor.sessionId!);
    const ttl = await harness.redis.ttl(key);
    expect(ttl).toBeGreaterThan(1790);
    expect(ttl).toBeLessThanOrEqual(1800);
    const stored = (await harness.redis.get(key))!;
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(registered.passwordHash!);
    expect((JSON.parse(stored) as { account: unknown }).account).toStrictEqual({
      kind: 'CONSUMER',
      id: registered.id,
      companyId: harness.company.id,
      name: 'Consumer',
      email: 'consumer@example.com',
      anonymous: false,
      sessionGeneration: 0,
    });

    const me = await visitor.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ email: 'consumer@example.com' });
    expect(me.json()).not.toHaveProperty('passwordHash');
    expect((await visitor.get('/api/auth/session')).json()).toMatchObject({ authenticated: true });

    // The token fetched before login died with that session.
    visitor.csrfToken = staleToken;
    expect((await visitor.post('/api/auth/logout')).statusCode).toBe(403);
  });

  it('requires a fresh CSRF token to log out, and ends the session in Redis', async () => {
    await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const visitor = browser();
    await visitor.csrf();
    expect((await login(visitor, 'consumer@example.com', PASSWORD)).statusCode).toBe(200);
    await visitor.csrf();
    const signedInCookie = visitor.cookie;
    const sessionId = visitor.sessionId!;

    expect((await visitor.post('/api/auth/logout', undefined, false)).statusCode).toBe(403);
    expect((await visitor.post('/api/auth/logout')).statusCode).toBe(204);
    expect(visitor.cookie).toBeUndefined();
    expect(await harness.redis.exists(harness.sessionKey(sessionId))).toBe(0);

    const replay = harness.browser();
    replay.cookie = signedInCookie;
    expect((await replay.get('/api/auth/me')).statusCode).toBe(401);
    expect((await replay.get('/api/auth/session')).json()).toMatchObject({ authenticated: false });
  });

  it('answers wrong credentials and disabled accounts alike, and never signs them in', async () => {
    const disabled = await registerConsumer(harness.db, harness.company.id, {
      name: 'Disabled',
      email: 'disabled@example.com',
      password: PASSWORD,
    });
    await harness.db.update(consumer).set({ enabled: false }).where(eq(consumer.id, disabled.id));
    await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const visitor = browser();
    await visitor.csrf();

    for (const [email, password] of [
      ['absent@example.com', PASSWORD],
      ['disabled@example.com', PASSWORD],
      ['consumer@example.com', 'wrong-password'],
    ] as const) {
      const refused = await login(visitor, email, password);
      expect(refused.statusCode).toBe(401);
      expect(refused.json<{ message: string }>().message).toBe('Invalid email or password');
      expect((await visitor.get('/api/auth/me')).statusCode).toBe(401);
    }
  });

  it('keeps consumers out of admin routes and lets an administrator in', async () => {
    await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const signedIn = browser();
    await signedIn.csrf();
    expect((await login(signedIn, 'consumer@example.com', PASSWORD)).statusCode).toBe(200);
    expect((await signedIn.get('/api/admin/probe')).statusCode).toBe(403);

    const admin = await staffBrowser('ADMIN', '11122233344');
    const probe = await admin.get('/api/admin/probe');
    expect(probe.statusCode).toBe(200);
    expect(probe.json()).toStrictEqual({ allowed: true });
    const account = (await admin.get('/api/auth/me')).json<Record<string, unknown>>();
    expect(account).toMatchObject({ kind: 'EMPLOYEE', scope: 'INSTALLATION', email: null });
    expect(account['role']).toMatchObject({ code: 'ADMIN', name: 'Administrador' });

    // A mediator is signed in but holds no INSTALLATION_CONFIGURE.
    const mediator = await staffBrowser('MEDIATOR', '55566677788');
    expect((await mediator.get('/api/admin/probe')).statusCode).toBe(403);
  });

  it('issues an anonymous consumer a key that is stored only as a hash', async () => {
    const visitor = browser();
    await visitor.csrf();
    const created = await visitor.post('/api/auth/anonymous');

    expect(created.statusCode).toBe(201);
    const body = created.json<{ account: Record<string, unknown>; accessKey: string }>();
    expect(body.account).toMatchObject({ anonymous: true, name: null, email: null });
    expect(body.account['permissions']).toContain('TICKET_SUBMIT');
    expect(body.accessKey).toMatch(
      /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}(-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}){2}$/,
    );

    // Usable at once, without a second round trip.
    const me = await visitor.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ anonymous: true });

    const [persisted] = await harness.db.select().from(consumer);
    expect(persisted!.passwordHash).toBeNull();
    // Neither stored column exposes the access code in the clear.
    expect(persisted!.keySelector).not.toBe(body.accessKey);
    expect(persisted!.keyVerifierHash).not.toBe(body.accessKey);
    expect(body.accessKey).not.toContain(persisted!.keySelector);
    expect(body.accessKey).not.toContain(persisted!.keyVerifierHash);
  });

  it('signs an anonymous consumer back in with the key and nothing else', async () => {
    const issuing = browser();
    await issuing.csrf();
    const created = (await issuing.post('/api/auth/anonymous')).json<{
      account: { id: string };
      accessKey: string;
    }>();

    const returning = browser();
    await returning.csrf();
    const signedIn = await returning.post('/api/auth/key', { key: created.accessKey });
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.json()).toMatchObject({ id: created.account.id, anonymous: true });
    expect((await returning.get('/api/auth/me')).statusCode).toBe(200);
    expect((await returning.get('/api/admin/probe')).statusCode).toBe(403);

    // Lowercase and missing hyphens are accepted as the same code.
    const formatted = browser();
    await formatted.csrf();
    const formattedSignIn = await formatted.post('/api/auth/key', {
      key: created.accessKey.replaceAll('-', '').toLowerCase(),
    });
    expect(formattedSignIn.statusCode).toBe(200);
    expect(formattedSignIn.json()).toMatchObject({ id: created.account.id, anonymous: true });

    // A wrong code, wrong length and malformed input are alike.
    const flippedChar = created.accessKey[0] === 'K' ? 'M' : 'K';
    for (const rejected of [
      `${flippedChar}${created.accessKey.slice(1)}`,
      created.accessKey.slice(0, 9),
      '0000-0000-0000',
      'not-a-code',
    ]) {
      const attacker = browser();
      await attacker.csrf();
      const refused = await attacker.post('/api/auth/key', { key: rejected });
      expect(refused.statusCode).toBe(401);
      expect(refused.json<{ message: string }>().message).toBe('Invalid email or password');
    }
  });

  it('retries anonymous registration when the first generated key selector collides', async () => {
    const firstKey = parseAccessKey('K7QM-4TXP-92HD')!;
    const fallbackKey = parseAccessKey('M3WJ-8RTC-45AB')!;

    await withCompany(harness.db, harness.company.id, (tx) =>
      registerAnonymous(tx, harness.company.id, () => firstKey),
    );

    const candidates = [firstKey, fallbackKey];
    let attempts = 0;
    const retried = await withCompany(harness.db, harness.company.id, (tx) =>
      registerAnonymous(tx, harness.company.id, () => {
        const next = candidates[attempts];
        attempts += 1;
        return next ?? fallbackKey;
      }),
    );

    expect(attempts).toBe(2);
    expect(retried.key).toStrictEqual(fallbackKey);
  });

  it('lets a Gov.br login reach only a provisioned employee, binding the subject once', async () => {
    const provisioned = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '12345678901',
      code: 'MEDIATOR',
    });

    // A citizen with no employee row is authenticated by Gov.br but is not staff.
    expect(await resolveGovLogin(harness.db, '99999999999', '99999999999')).toBeNull();

    // Formatting differences in the CPF claim must not block the match.
    const linked = await resolveGovLogin(harness.db, '123.456.789-01', 'gov-subject-1');
    expect(linked?.id).toBe(provisioned.id);
    expect(linked?.govSub).toBe('gov-subject-1');
    expect(linked?.version).toBe(1);

    // Once bound, the subject alone resolves the employee.
    expect((await resolveGovLogin(harness.db, null, 'gov-subject-1'))?.id).toBe(provisioned.id);

    // An employee already bound to another Gov.br account is not rebound by CPF.
    expect(await resolveGovLogin(harness.db, '12345678901', 'gov-subject-2')).toBeNull();
    const [stillBound] = await harness.db
      .select()
      .from(employee)
      .where(eq(employee.id, provisioned.id));
    expect(stillBound?.govSub).toBe('gov-subject-1');
    expect(stillBound?.version).toBe(1);

    // A disabled employee cannot sign in even with a valid federated identity.
    await harness.db
      .update(employee)
      .set({ enabled: false })
      .where(eq(employee.id, provisioned.id));
    expect(await resolveGovLogin(harness.db, '12345678901', 'gov-subject-1')).toBeNull();
  });

  it('cannot authenticate with an expired Redis session', async () => {
    await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const visitor = browser();
    await visitor.csrf();
    expect((await login(visitor, 'consumer@example.com', PASSWORD)).statusCode).toBe(200);

    expect(await harness.redis.expire(harness.sessionKey(visitor.sessionId!), 0)).toBe(1);
    expect((await visitor.get('/api/auth/me')).statusCode).toBe(401);
  });

  it('treats a session written in an older shape as signed out', async () => {
    await registerConsumer(harness.db, harness.company.id, {
      name: 'Consumer',
      email: 'consumer@example.com',
      password: PASSWORD,
    });
    const visitor = browser();
    await visitor.csrf();
    await login(visitor, 'consumer@example.com', PASSWORD);
    const key = harness.sessionKey(visitor.sessionId!);
    const stored = JSON.parse((await harness.redis.get(key))!) as { account: { id: string } };
    stored.account = { id: stored.account.id, username: 'consumer@example.com' } as { id: string };
    await harness.redis.set(key, JSON.stringify(stored));

    expect((await visitor.get('/api/auth/me')).statusCode).toBe(401);
  });

  it('creates one account from concurrent registrations and reports the rest as conflicts', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        registerConsumer(harness.db, harness.company.id, {
          name: 'Consumer',
          email: 'race@example.com',
          password: PASSWORD,
        }),
      ),
    );

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results) {
      if (result.status === 'rejected') {
        expect(result.reason).toMatchObject({ statusCode: 409 });
      }
    }
    expect(await harness.db.$count(consumer)).toBe(1);
  });
});
