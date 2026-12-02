import {
  AdminAiSettingsResponse,
  AiStatusResponse,
  ApiError,
  AuditLogPage,
} from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { companyAiSettings } from '../src/db/schema';
import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertCompany, insertEmployee } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

const SECRETS_KEY = Buffer.alloc(32, 9).toString('base64');
const API_KEY = 'sk-test-company-key-1234';

const ASSIST = {
  improvedProblem: 'Fui cobrado duas vezes.',
  improvedRequest: null,
  suggestedCategoryId: null,
  suggestedTicketType: 'RECLAMACAO',
  moderationStatus: 'NONE',
  moderationWarnings: [],
  notes: [],
};
const openAiAnswer = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(ASSIST) } }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });

/** The address a `fetch` call went to. */
const urlOf = (input: Parameters<typeof fetch>[0] | undefined) =>
  input instanceof Request ? input.url : input instanceof URL ? input.href : input;

const settingsBody = (overrides: object = {}) => ({
  enabled: true,
  provider: 'openai',
  model: 'gpt-4o-mini',
  customBaseUrl: null,
  apiKey: API_KEY,
  ...overrides,
});

describe('per-company AI settings', () => {
  let harness: Harness;
  const providerFetch = vi.fn<typeof fetch>();
  beforeAll(async () => {
    harness = await startHarness({ AI_SECRETS_KEY: SECRETS_KEY }, { aiFetch: providerFetch });
  });
  beforeEach(async () => {
    await harness.reset();
    providerFetch.mockReset();
    providerFetch.mockImplementation(async () => openAiAnswer());
  });
  afterAll(async () => {
    await harness.close();
  });

  async function admin(companyId = harness.company.id, cpf = '20000000004') {
    const row = await insertEmployee(harness.db, { companyId, cpf, code: 'ADMIN', name: 'Admin' });
    return signInEmployee(harness, row.id);
  }
  const put = (browser: Browser, payload: object) =>
    browser.send({ method: 'PUT', url: '/api/admin/ai-settings', payload }, true);
  const settingsOf = async (browser: Browser) =>
    AdminAiSettingsResponse.parse((await browser.get('/api/admin/ai-settings')).json());

  it('starts with AI off and nothing stored', async () => {
    expect(await settingsOf(await admin())).toStrictEqual({
      enabled: false,
      provider: null,
      model: null,
      customBaseUrl: null,
      keyConfigured: false,
      keyHint: null,
      keyStorageAvailable: true,
      version: null,
    });
    const consumer = await signInConsumer(harness);
    expect(AiStatusResponse.parse((await consumer.get('/api/ai/status')).json())).toStrictEqual({
      enabled: false,
      provider: 'disabled',
    });
  });

  it('stores the key sealed, never returns it, and calls the provider with it', async () => {
    const browser = await admin();
    const saved = await put(browser, settingsBody());
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.body).not.toContain(API_KEY);
    expect(AdminAiSettingsResponse.parse(saved.json())).toMatchObject({
      enabled: true,
      provider: 'openai',
      keyConfigured: true,
      keyHint: '1234',
      version: 0,
    });

    const [row] = await harness.db.select().from(companyAiSettings);
    expect(row?.apiKeyCiphertext).toBeTruthy();
    expect(row?.apiKeyCiphertext).not.toContain(API_KEY);

    const audit = AuditLogPage.parse(
      (await browser.get('/api/admin/audit?action=AI_SETTINGS_UPDATED')).json(),
    );
    expect(audit.data).toHaveLength(1);
    expect(JSON.stringify(audit.data[0])).not.toContain(API_KEY);
    expect(JSON.stringify(audit.data[0])).not.toContain('1234');

    await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const consumer = await signInConsumer(harness);
    expect(AiStatusResponse.parse((await consumer.get('/api/ai/status')).json())).toStrictEqual({
      enabled: true,
      provider: 'openai',
    });
    const assist = await consumer.post('/api/ai/complaint-assist', { problem: 'Cobrança dupla' });
    expect(assist.statusCode, assist.body).toBe(200);
    const [url, init] = providerFetch.mock.calls[0] ?? [];
    expect(urlOf(url)).toBe('https://api.openai.com/v1/chat/completions');
    expect((init?.headers as Record<string, string>).authorization).toBe(`Bearer ${API_KEY}`);
  });

  it('keeps the stored key unless a new one is sent, and asks for one when it must', async () => {
    const browser = await admin();
    await put(browser, settingsBody());
    const kept = await put(browser, settingsBody({ apiKey: undefined, model: 'gpt-4.1-mini' }));
    expect(AdminAiSettingsResponse.parse(kept.json())).toMatchObject({
      model: 'gpt-4.1-mini',
      keyHint: '1234',
      version: 1,
    });

    // The stored key is not sent to a new endpoint unless it is typed again.
    const otherEndpoint = await put(
      browser,
      settingsBody({
        apiKey: undefined,
        model: 'gpt-4.1-mini',
        customBaseUrl: 'https://x.example.com/v1',
      }),
    );
    expect(otherEndpoint.statusCode).toBe(400);
    expect(ApiError.parse(otherEndpoint.json()).fieldErrors.apiKey).toBeTruthy();

    const otherProvider = await put(
      browser,
      settingsBody({ apiKey: undefined, provider: 'gemini' }),
    );
    expect(otherProvider.statusCode).toBe(400);
    expect(ApiError.parse(otherProvider.json()).fieldErrors.apiKey).toBeTruthy();

    await browser.send({ method: 'DELETE', url: '/api/admin/ai-settings' }, true);
    const noKey = await put(browser, settingsBody({ apiKey: undefined }));
    expect(noKey.statusCode).toBe(400);
    expect(ApiError.parse(noKey.json()).fieldErrors.apiKey).toBeTruthy();
    // Saving it switched off needs no key.
    expect(
      (await put(browser, settingsBody({ apiKey: undefined, enabled: false }))).statusCode,
    ).toBe(200);
  });

  it('refuses a stale version', async () => {
    const browser = await admin();
    await put(browser, settingsBody());
    const stale = await put(browser, settingsBody({ version: 5 }));
    expect(stale.statusCode).toBe(409);
    expect(ApiError.parse(stale.json()).code).toBe('VERSION_CONFLICT');
    const first = await put(browser, settingsBody({ version: 0 }));
    expect(first.statusCode).toBe(200);
  });

  it('calls a custom endpoint only when it is a public https address', async () => {
    const browser = await admin();
    for (const customBaseUrl of [
      'http://gateway.example.com/v1',
      'https://localhost/v1',
      'https://169.254.169.254/latest',
      'https://10.0.0.8/v1',
    ]) {
      const refused = await put(browser, settingsBody({ customBaseUrl }));
      expect(refused.statusCode, customBaseUrl).toBe(400);
      expect(ApiError.parse(refused.json()).fieldErrors.customBaseUrl).toBeTruthy();
    }

    const saved = await put(
      browser,
      settingsBody({ customBaseUrl: 'https://gateway.example.com/v1/' }),
    );
    expect(AdminAiSettingsResponse.parse(saved.json()).customBaseUrl).toBe(
      'https://gateway.example.com/v1',
    );
    const consumer = await signInConsumer(harness);
    await consumer.post('/api/ai/complaint-assist', { problem: 'Cobrança dupla' });
    expect(urlOf(providerFetch.mock.calls[0]?.[0])).toBe(
      'https://gateway.example.com/v1/chat/completions',
    );
  });

  it('is for administrators only, and each company sees and uses only its own', async () => {
    const mediator = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '20000000001',
      code: 'MEDIATOR',
      name: 'Mediadora',
    });
    const staff = await signInEmployee(harness, mediator.id);
    expect((await staff.get('/api/admin/ai-settings')).statusCode).toBe(403);
    expect((await put(staff, settingsBody())).statusCode).toBe(403);
    const consumer = await signInConsumer(harness);
    expect((await consumer.get('/api/admin/ai-settings')).statusCode).toBe(403);

    await put(await admin(), settingsBody());

    const other = await insertCompany(harness.db, 'other-company');
    const otherAdminRow = await insertEmployee(harness.db, {
      companyId: other.id,
      cpf: '30000000010',
      code: 'ADMIN',
      name: 'Outra',
    });
    const outsider = new Browser(harness.app, 'other-company');
    expect((await outsider.get(`/__test/sign-in/employee/${otherAdminRow.id}`)).statusCode).toBe(
      204,
    );
    await outsider.csrf();
    expect(await settingsOf(outsider)).toMatchObject({ keyConfigured: false, version: null });
    expect(AiStatusResponse.parse((await outsider.get('/api/ai/status')).json()).enabled).toBe(
      false,
    );
  });

  it('falls back once the settings are removed', async () => {
    const browser = await admin();
    await put(browser, settingsBody());
    const removed = await browser.send({ method: 'DELETE', url: '/api/admin/ai-settings' }, true);
    expect(removed.statusCode).toBe(204);
    expect(await settingsOf(browser)).toMatchObject({ keyConfigured: false, version: null });
    expect(await harness.db.select().from(companyAiSettings)).toHaveLength(0);
  });
});

describe('per-company AI settings without an encryption key', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  afterAll(async () => {
    await harness.close();
  });

  it('says keys cannot be stored and refuses one', async () => {
    await harness.reset();
    const row = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '20000000004',
      code: 'ADMIN',
      name: 'Admin',
    });
    const browser = await signInEmployee(harness, row.id);
    expect(
      AdminAiSettingsResponse.parse((await browser.get('/api/admin/ai-settings')).json())
        .keyStorageAvailable,
    ).toBe(false);
    const refused = await browser.send(
      { method: 'PUT', url: '/api/admin/ai-settings', payload: settingsBody() },
      true,
    );
    expect(refused.statusCode).toBe(409);
  });
});
