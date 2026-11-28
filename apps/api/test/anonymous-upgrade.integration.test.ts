import type {
  AccountResponse,
  AnonymousRegistrationResponse,
  SubmitTicketResponse,
} from '@residencia/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { withCompany } from '../src/db';
import { consumer } from '../src/db/schema';
import { registerConsumer } from '../src/modules/auth/accounts';
import { verifyPassword } from '../src/modules/auth/password';
import { insertCategory, insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, clearDatabase, startHarness } from './support/harness';

const PASSWORD = 'a-long-test-password';

describe('anonymous account upgrade (POST /api/auth/upgrade)', () => {
  let harness: Harness;
  const browsers: Browser[] = [];

  const browser = (companySlug?: string) => {
    const created = companySlug ? new Browser(harness.app, companySlug) : harness.browser();
    browsers.push(created);
    return created;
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

  it('upgrades an anonymous consumer in place, preserves tickets, rotates session and revokes the old access key', async () => {
    const cat = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const client = browser();
    await client.csrf();

    const anonRes = await client.post('/api/auth/anonymous');
    expect(anonRes.statusCode).toBe(201);
    const { account: anonAccount, accessKey: initialKey } =
      anonRes.json<AnonymousRegistrationResponse>();
    expect(anonAccount.anonymous).toBe(true);

    // Refresh CSRF after session rotation from anonymous sign-in.
    await client.csrf();

    // Submit a ticket while anonymous (binds key to the ticket's tracking code).
    const ticketRes = await client.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: cat.id,
      problem: 'Cobrança indevida',
      details: 'Cobrança duplicada na fatura mensal.',
    });
    expect(ticketRes.statusCode).toBe(201);
    const { ticket: createdTicket } = ticketRes.json<SubmitTicketResponse>();

    const sessionBefore = client.sessionId;
    const upgradeRes = await client.post('/api/auth/upgrade', {
      name: '  Maria Silva  ',
      email: '  Maria.Silva@Example.com  ',
      password: PASSWORD,
    });
    expect(upgradeRes.statusCode).toBe(200);
    const upgraded = upgradeRes.json<AccountResponse>();
    expect(upgraded.id).toBe(anonAccount.id);
    expect(upgraded.anonymous).toBe(false);
    expect(upgraded.name).toBe('Maria Silva');
    expect(upgraded.email).toBe('maria.silva@example.com');
    expect(upgraded.kind).toBe('CONSUMER');

    // Session must rotate on upgrade.
    expect(client.sessionId).toBeDefined();
    expect(client.sessionId).not.toBe(sessionBefore);

    // Verify DB row: email/password stored, access key columns revoked, version incremented.
    const [row] = await withCompany(harness.db, harness.company.id, (tx) =>
      tx.select().from(consumer).where(eq(consumer.id, anonAccount.id)),
    );
    expect(row?.email).toBe('maria.silva@example.com');
    expect(row?.name).toBe('Maria Silva');
    expect(row?.keySelector).toBeNull();
    expect(row?.keyVerifierHash).toBeNull();
    expect(await verifyPassword(PASSWORD, row?.passwordHash ?? null)).toBe(true);

    // Refresh CSRF after session rotation.
    await client.csrf();

    // Session & /me reflect identified account.
    const me = await client.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(me.json<AccountResponse>().anonymous).toBe(false);

    // Ticket created while anonymous is preserved and still readable.
    const listRes = await client.get('/api/tickets');
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json<{ data: { id: string }[] }>().data.map((t) => t.id)).toContain(
      createdTicket.id,
    );

    const detailRes = await client.get(`/api/tickets/${createdTicket.id}`);
    expect(detailRes.statusCode).toBe(200);

    // Upgraded consumer is no longer limited to a single anonymous ticket.
    const secondTicketRes = await client.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: cat.id,
      problem: 'Segundo chamado',
      details: 'Agora com conta identificada.',
    });
    expect(secondTicketRes.statusCode).toBe(201);

    // Old access key and tracking code are permanently revoked.
    const other = browser();
    await other.csrf();
    expect((await other.post('/api/auth/key', { key: initialKey })).statusCode).toBe(401);
    expect((await other.post('/api/auth/key', { key: createdTicket.trackingCode })).statusCode).toBe(
      401,
    );

    // Signing out and logging back in with email + password works and preserves tickets.
    expect((await client.post('/api/auth/logout')).statusCode).toBe(204);
    await client.csrf();
    const loginRes = await client.post('/api/auth/login', {
      email: 'maria.silva@example.com',
      password: PASSWORD,
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json<AccountResponse>().id).toBe(anonAccount.id);

    const afterLoginDetail = await client.get(`/api/tickets/${createdTicket.id}`);
    expect(afterLoginDetail.statusCode).toBe(200);
  });

  it('rejects unauthenticated callers, missing CSRF, employees and already-identified consumers', async () => {
    const visitor = browser();
    await visitor.csrf();
    expect(
      (
        await visitor.post('/api/auth/upgrade', {
          name: 'Ana',
          email: 'ana@example.com',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(401);

    // Missing CSRF on an authenticated anonymous session returns 403.
    const anon = browser();
    await anon.csrf();
    expect((await anon.post('/api/auth/anonymous')).statusCode).toBe(201);
    expect(
      (
        await anon.post(
          '/api/auth/upgrade',
          { name: 'Ana', email: 'ana@example.com', password: PASSWORD },
          false,
        )
      ).statusCode,
    ).toBe(403);

    // Employee caller gets 403.
    const staff = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '12345678909',
      code: 'MEDIATOR',
    });
    const staffClient = browser();
    expect((await staffClient.get(`/__test/sign-in/employee/${staff.id}`)).statusCode).toBe(204);
    await staffClient.csrf();
    expect(
      (
        await staffClient.post('/api/auth/upgrade', {
          name: 'Staff',
          email: 'staff@example.com',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(403);

    // Already-identified consumer gets 409.
    await withCompany(harness.db, harness.company.id, (tx) =>
      registerConsumer(tx, harness.company.id, {
        name: 'Already Identified',
        email: 'identified@example.com',
        password: PASSWORD,
      }),
    );
    const identified = browser();
    await identified.csrf();
    expect(
      (
        await identified.post('/api/auth/login', {
          email: 'identified@example.com',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(200);
    await identified.csrf();
    expect(
      (
        await identified.post('/api/auth/upgrade', {
          name: 'Again',
          email: 'again@example.com',
          password: PASSWORD,
        })
      ).statusCode,
    ).toBe(409);
  });

  it('rejects duplicate email with 409 without revoking the anonymous access key, while allowing same email in another company', async () => {
    await withCompany(harness.db, harness.company.id, (tx) =>
      registerConsumer(tx, harness.company.id, {
        name: 'Existing',
        email: 'taken@example.com',
        password: PASSWORD,
      }),
    );

    const anon = browser();
    await anon.csrf();
    const { accessKey } = (
      await anon.post('/api/auth/anonymous')
    ).json<AnonymousRegistrationResponse>();
    await anon.csrf();

    const conflict = await anon.post('/api/auth/upgrade', {
      name: 'Duplicate',
      email: 'TAKEN@example.com',
      password: PASSWORD,
    });
    expect(conflict.statusCode).toBe(409);

    // The anonymous access key must still work because the failed upgrade did not mutate the row.
    const retryKey = browser();
    await retryKey.csrf();
    expect((await retryKey.post('/api/auth/key', { key: accessKey })).statusCode).toBe(200);

    // Same email in a different company succeeds (multi-tenant isolation).
    const otherCompany = await insertCompany(harness.db, 'other-company');
    const otherAnon = browser(otherCompany.slug);
    await otherAnon.csrf();
    expect((await otherAnon.post('/api/auth/anonymous')).statusCode).toBe(201);
    await otherAnon.csrf();
    const otherUpgrade = await otherAnon.post('/api/auth/upgrade', {
      name: 'Other Tenant',
      email: 'taken@example.com',
      password: PASSWORD,
    });
    expect(otherUpgrade.statusCode).toBe(200);
  });

  it('validates password length and handles concurrent double-upgrade races', async () => {
    const anon = browser();
    await anon.csrf();
    expect((await anon.post('/api/auth/anonymous')).statusCode).toBe(201);
    await anon.csrf();

    const shortPass = await anon.post('/api/auth/upgrade', {
      name: 'Ana',
      email: 'ana@example.com',
      password: 'short',
    });
    expect(shortPass.statusCode).toBe(400);

    // Two concurrent requests for the same anonymous session: one succeeds, one gets 409.
    const [first, second] = await Promise.all([
      anon.post('/api/auth/upgrade', {
        name: 'Ana Um',
        email: 'ana1@example.com',
        password: PASSWORD,
      }),
      anon.post('/api/auth/upgrade', {
        name: 'Ana Dois',
        email: 'ana2@example.com',
        password: PASSWORD,
      }),
    ]);
    expect([first.statusCode, second.statusCode].sort()).toStrictEqual([200, 409]);
  });
});
