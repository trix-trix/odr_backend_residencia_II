import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { withCompany } from '../src/db';
import { consumer, passwordResetToken } from '../src/db/schema';
import { registerAnonymous, registerConsumer } from '../src/modules/auth/accounts';
import { PASSWORD_RESET_TTL_MS } from '../src/modules/auth/password-reset';
import { insertCompany } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const EMAIL = 'ana@example.com';
const OLD_PASSWORD = 'a-long-old-password';
const NEW_PASSWORD = 'a-brand-new-password';

/** Password reset over real PostgreSQL and Redis sessions, with the recording mailer. */
describe('password reset', () => {
  let harness: Harness;
  const browsers: Browser[] = [];

  const browser = async () => {
    const created = harness.browser();
    browsers.push(created);
    await created.csrf();
    return created;
  };

  const register = (companyId = harness.company.id, email = EMAIL) =>
    withCompany(harness.db, companyId, (tx) =>
      registerConsumer(tx, companyId, { name: 'Ana', email, password: OLD_PASSWORD }),
    );

  /** Asks for a link and returns the token from the e-mail the mailer recorded. */
  async function requestToken(email = EMAIL): Promise<string> {
    const visitor = await browser();
    const before = harness.mailer.sent.length;
    const response = await visitor.post('/api/auth/password-reset/request', { email });
    expect(response.statusCode, response.body).toBe(204);
    await vi.waitFor(() => expect(harness.mailer.sent.length).toBe(before + 1));
    const text = harness.mailer.sent.at(-1)!.text;
    const match = /\/e\/[^/]+\/redefinir-senha#token=([A-Za-z0-9_-]{43})/.exec(text);
    expect(match, text).not.toBeNull();
    return match![1]!;
  }

  const confirm = async (token: string, password = NEW_PASSWORD) =>
    (await browser()).post('/api/auth/password-reset/confirm', { token, password });

  const login = async (password: string) =>
    (await browser()).post('/api/auth/login', { email: EMAIL, password });

  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
    harness.mailer.sent.length = 0;
    harness.mailer.fail = false;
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

  it('e-mails a link that sets a new password once, storing only its hash', async () => {
    await register();
    const token = await requestToken(' ANA@example.com ');

    const mail = harness.mailer.sent.at(-1)!;
    expect(mail.to).toBe(EMAIL);
    expect(mail.text).toContain(`/e/${harness.company.slug}/redefinir-senha#token=`);
    const [stored] = await harness.db.select().from(passwordResetToken);
    expect(stored?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.tokenHash).not.toContain(token);

    expect((await confirm(token)).statusCode).toBe(204);
    expect((await login(OLD_PASSWORD)).statusCode).toBe(401);
    expect((await login(NEW_PASSWORD)).statusCode).toBe(200);

    // Used up: the same link is refused, and no token is left behind.
    const again = await confirm(token, 'yet-another-password');
    expect(again.statusCode).toBe(400);
    expect(await harness.db.select().from(passwordResetToken)).toHaveLength(0);
  });

  it('answers the same, and sends nothing, for an e-mail with no identified account', async () => {
    await withCompany(harness.db, harness.company.id, (tx) =>
      registerAnonymous(tx, harness.company.id),
    );
    const visitor = await browser();
    const response = await visitor.post('/api/auth/password-reset/request', {
      email: 'nobody@example.com',
    });
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe('');
    expect(harness.mailer.sent).toHaveLength(0);
    expect(await harness.db.select().from(passwordResetToken)).toHaveLength(0);
  });

  it('sends nothing for a disabled account or for the same e-mail in another company', async () => {
    const other = await insertCompany(harness.db, 'other-company');
    await register(other.id);
    const disabled = await register();
    await harness.db.update(consumer).set({ enabled: false }).where(eq(consumer.id, disabled.id));

    const visitor = await browser();
    expect(
      (await visitor.post('/api/auth/password-reset/request', { email: EMAIL })).statusCode,
    ).toBe(204);
    expect(harness.mailer.sent).toHaveLength(0);
  });

  it('keeps only the newest link working', async () => {
    await register();
    const first = await requestToken();
    const second = await requestToken();

    expect((await confirm(first)).statusCode).toBe(400);
    expect((await confirm(second)).statusCode).toBe(204);
  });

  it('refuses an expired link', async () => {
    await register();
    const token = await requestToken();
    await harness.db.update(passwordResetToken).set({ expiresAt: new Date(Date.now() - 1000) });

    expect((await confirm(token)).statusCode).toBe(400);
    expect((await login(OLD_PASSWORD)).statusCode).toBe(200);
  });

  it('refuses a malformed token, a weak password and an unknown token alike', async () => {
    await register();
    const token = await requestToken();

    expect((await confirm('short')).statusCode).toBe(400);
    expect((await confirm(token, 'too-short')).statusCode).toBe(400);
    expect((await confirm('A'.repeat(43))).statusCode).toBe(400);
    // None of those used the real link up.
    expect((await confirm(token)).statusCode).toBe(204);
  });

  it('signs out every session the account had, on its next request', async () => {
    await register();
    const signedIn = await browser();
    expect(
      (await signedIn.post('/api/auth/login', { email: EMAIL, password: OLD_PASSWORD })).statusCode,
    ).toBe(200);
    expect((await signedIn.get('/api/auth/me')).statusCode).toBe(200);

    expect((await confirm(await requestToken())).statusCode).toBe(204);

    expect((await signedIn.get('/api/auth/me')).statusCode).toBe(401);
    const [row] = await harness.db.select().from(consumer);
    expect(row?.sessionGeneration).toBe(1);
  });

  it('does not let a link from one company reset an account in another', async () => {
    const other = await insertCompany(harness.db, 'other-company');
    await register(other.id);
    await register();
    const token = await requestToken();

    const elsewhere = await browser();
    elsewhere.company = other.slug;
    await elsewhere.csrf();
    const response = await elsewhere.post('/api/auth/password-reset/confirm', {
      token,
      password: NEW_PASSWORD,
    });
    expect(response.statusCode).toBe(400);
  });

  it('answers 204 even when the mail server fails', async () => {
    await register();
    harness.mailer.fail = true;
    const visitor = await browser();
    const response = await visitor.post('/api/auth/password-reset/request', { email: EMAIL });
    expect(response.statusCode).toBe(204);
  });

  it('needs the CSRF token on both endpoints', async () => {
    const visitor = harness.browser();
    browsers.push(visitor);
    await visitor.csrf();
    const request = await visitor.post('/api/auth/password-reset/request', { email: EMAIL }, false);
    expect(request.statusCode).toBe(403);
    const confirmed = await visitor.post(
      '/api/auth/password-reset/confirm',
      { token: 'A'.repeat(43), password: NEW_PASSWORD },
      false,
    );
    expect(confirmed.statusCode).toBe(403);
  });

  it('lasts thirty minutes', () => {
    expect(PASSWORD_RESET_TTL_MS).toBe(30 * 60 * 1000);
  });
});
