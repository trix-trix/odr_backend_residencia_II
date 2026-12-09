import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { Browser, type Harness, startHarness } from './support/harness';

/** Limits are small here; the shared harness raises them so other suites can log in freely. */
describe('auth rate limits', () => {
  let harness: Harness;
  const browsers: Browser[] = [];

  beforeAll(async () => {
    harness = await startHarness({
      AUTH_LOGIN_RATE_LIMIT: '2',
      AUTH_ANONYMOUS_RATE_LIMIT: '1',
      COMPANY_SIGNUP_RATE_LIMIT: '2',
    });
    // Counters outlive a run for up to a window, and inject callers all share one IP.
    const window = Math.floor(Date.now() / 1000 / 60);
    const keys = ['auth-login', 'auth-anonymous', 'company-signup'].flatMap((name) =>
      [window - 1, window].map(
        (w) => `${harness.config.session.namespace}:rate:${name}:127.0.0.1:${w}`,
      ),
    );
    await harness.redis.del(keys);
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

  it('answers 429 once an IP exceeds the login limit', async () => {
    const visitor = harness.browser();
    browsers.push(visitor);
    await visitor.csrf();
    const attempt = () =>
      visitor.post('/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password' });

    expect((await attempt()).statusCode).toBe(401);
    expect((await attempt()).statusCode).toBe(401);
    const limited = await attempt();
    expect(limited.statusCode).toBe(429);
    expect(limited.json<{ message: string }>().message).toMatch(/too many requests/i);
  });

  it('counts staff and consumer logins in one bucket, so switching buys no guesses', async () => {
    const window = Math.floor(Date.now() / 1000 / 60);
    await harness.redis.del(
      [window - 1, window].map(
        (w) => `${harness.config.session.namespace}:rate:auth-login:127.0.0.1:${w}`,
      ),
    );
    const visitor = harness.browser();
    browsers.push(visitor);
    await visitor.csrf();
    const staffAttempt = () =>
      visitor.post('/api/auth/staff-login', { cpf: '52998224725', password: 'wrong-password' });

    expect((await staffAttempt()).statusCode).toBe(401);
    expect(
      (
        await visitor.post('/api/auth/login', {
          email: 'nobody@example.com',
          password: 'wrong-password',
        })
      ).statusCode,
    ).toBe(401);
    expect((await staffAttempt()).statusCode).toBe(429);
  });

  it('limits anonymous minting by IP, so a minted account does not reset it', async () => {
    const visitor = harness.browser();
    browsers.push(visitor);
    await visitor.csrf();
    expect((await visitor.post('/api/auth/anonymous')).statusCode).toBe(201);
    // Signed in as the account just minted, this caller is the same IP and still over the limit.
    await visitor.csrf();
    expect((await visitor.post('/api/auth/anonymous')).statusCode).toBe(429);
    // Nor does a fresh visitor from the same address get a bucket of its own.
    const another = harness.browser();
    browsers.push(another);
    await another.csrf();
    expect((await another.post('/api/auth/anonymous')).statusCode).toBe(429);
  });

  it('limits company signups per IP', async () => {
    const visitor = new Browser(harness.app, null);
    browsers.push(visitor);
    await visitor.csrf();
    const attempt = (slug: string) =>
      visitor.post('/api/companies', {
        slug,
        legalName: 'Acme Ltda',
        tradeName: 'Acme',
        cpfCnpj: '11222333000181',
        admin: { name: 'Ana', cpf: '52998224725', password: 'a-long-test-password' },
      });

    expect((await attempt('acme-one')).statusCode).toBe(201);
    expect((await attempt('acme-two')).statusCode).toBe(201);
    expect((await attempt('acme-three')).statusCode).toBe(429);
  });
});
