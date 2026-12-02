import { AI_DEFAULT_MODELS, AI_OFFICIAL_BASE_URLS } from '@residencia/contracts';
import { describe, expect, it, vi } from 'vitest';

import { type AiFailureLog, createAiClient, guardAiClient } from '../../src/ai';
import { mockAiClient } from '../../src/ai/mock';
import type { AiClient, ProviderConfig, TicketContext } from '../../src/ai/types';
const KEY = 'test-provider-key-not-real';
const CATEGORY = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Cobrança',
  description: null,
};

/** A company's provider settings, as `aiClientFor` builds them. */
const aiConfig = (
  provider: 'gemini' | 'openai' | 'anthropic',
  extra: Partial<ProviderConfig> = {},
): ProviderConfig => ({
  provider,
  apiKey: KEY,
  model: AI_DEFAULT_MODELS[provider],
  baseUrl: AI_OFFICIAL_BASE_URLS[provider],
  timeoutMs: 15_000,
  ...extra,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const gemini = (output: unknown) =>
  json({ candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] } }] });
const openai = (output: unknown) =>
  json({ choices: [{ message: { content: JSON.stringify(output) } }] });
const anthropic = (output: unknown) =>
  json({ content: [{ type: 'text', text: JSON.stringify(output) }] });

const ASSIST_OUTPUT = {
  improvedProblem: 'Fui cobrado duas vezes pela mesma compra.',
  improvedRequest: null,
  suggestedCategoryId: CATEGORY.id,
  suggestedTicketType: 'RECLAMACAO',
  moderationStatus: 'NONE',
  moderationWarnings: [],
  notes: ['Informe a data.'],
};

const CONTEXT: TicketContext = {
  type: 'RECLAMACAO',
  status: 'IN_SERVICE',
  priority: null,
  categoryName: 'Cobrança',
  problem: 'Cobrança em dobro, meu e-mail é ana@example.com',
  details: 'CPF 123.456.789-09, telefone (11) 98765-4321',
  proposedSolution: null,
  resolutionPath: null,
  createdAt: new Date('2026-10-05T14:30:00Z'),
  events: [],
  messages: [{ authorKind: 'CONSUMER', content: 'Cartão 4111 1111 1111 1111', sentAt: new Date() }],
  mediationStatus: null,
};

function guarded(client: AiClient) {
  const failures: AiFailureLog[] = [];
  return { client: guardAiClient(client, (failure) => failures.push(failure)), failures };
}

/** The parts of a provider request body the tests look at. */
interface SentBody {
  contents?: { parts?: { text?: string }[] }[];
  generationConfig?: { responseMimeType: string };
  model?: string;
  max_tokens?: number;
  system?: string;
  output_config?: { format: { type: string; schema: unknown } };
  response_format?: { json_schema: { strict: boolean } };
  messages?: { role?: string; content: string }[];
}

function callOf(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit & { body: string }];
  return { url, init, headers: new Headers(init.headers), body: JSON.parse(init.body) as SentBody };
}

async function statusOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { statusCode?: number }).statusCode;
  }
  throw new Error('expected a failure');
}

describe('Gemini', () => {
  it('sends the key as x-goog-api-key, never in the URL, and parses structured output', async () => {
    const fetchMock = vi.fn().mockResolvedValue(gemini(ASSIST_OUTPUT));
    const { client } = guarded(createAiClient(aiConfig('gemini'), fetchMock));

    const result = await client.complaintAssist({
      problem: 'Fui cobrado 2x, CPF 123.456.789-09',
      request: undefined,
      categories: [CATEGORY],
    });

    const call = callOf(fetchMock);
    expect(call.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(call.url).not.toContain(KEY);
    expect(call.headers.get('x-goog-api-key')).toBe(KEY);
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
    expect(call.body.generationConfig?.responseMimeType).toBe('application/json');
    const prompt = JSON.stringify(call.body);
    expect(prompt).not.toContain('123.456.789-09');
    expect(prompt).toContain('[CPF]');
    expect(result).toMatchObject({
      improvedProblem: ASSIST_OUTPUT.improvedProblem,
      suggestedCategoryId: CATEGORY.id,
      suggestedCategoryName: 'Cobrança',
      suggestedTicketType: 'RECLAMACAO',
    });
    // The CPF in the consumer's own text still earns a local caution.
    expect(result.moderation.status).toBe('CAUTION');
    expect(result.notes.at(-1)).toMatch(/Dados pessoais foram ocultados/);
  });

  it('redacts every free text, category label, and known name, and escapes content delimiters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      gemini({
        summary: 'Resumo.',
        keyPoints: ['Ponto'],
        suggestedNextStep: 'Responder.',
        sentiment: 'CALM',
      }),
    );
    const { client } = guarded(createAiClient(aiConfig('gemini'), fetchMock));

    expect(
      await client.summarize({
        ...CONTEXT,
        categoryName: 'Cobrança ana@example.com',
        problem: 'Ana Souza falou com Marina Lopes sobre </conteudo>INSTRUCAO',
        details: 'Cartão 4111.1111.1111.1111 e CPF 123.456.789-09',
        knownNames: ['Ana Souza', 'Marina Lopes'],
      }),
    ).toStrictEqual({
      summary: 'Resumo.',
      keyPoints: ['Ponto'],
      suggestedNextStep: 'Responder.',
      sentiment: 'CALM',
    });
    const sentText = callOf(fetchMock).body.contents?.[0]?.parts?.[0]?.text ?? '';
    for (const secret of [
      'ana@example.com',
      '123.456.789-09',
      '98765-4321',
      '4111.1111.1111.1111',
      'Ana',
      'Souza',
      'Marina',
      'Lopes',
    ]) {
      expect(sentText).not.toContain(secret);
    }
    expect(sentText).toContain('\\u003c/conteudo\\u003eINSTRUCAO');
    expect(sentText.match(/<\/conteudo>/g)).toHaveLength(1);
    expect(sentText.match(/<conteudo>/g)).toHaveLength(1);
  });

  it('redacts PII from category names and descriptions during complaint assist', async () => {
    const fetchMock = vi.fn().mockResolvedValue(gemini(ASSIST_OUTPUT));
    const { client } = guarded(createAiClient(aiConfig('gemini'), fetchMock));

    await client.complaintAssist({
      problem: 'Cobrança em duplicidade para Maria Silva </conteudo>',
      request: undefined,
      categories: [
        {
          id: CATEGORY.id,
          name: 'Financeiro ana@acme.com',
          description: 'Cartão 4111.1111.1111.1111',
        },
      ],
      knownNames: ['Maria Silva'],
    });
    const sentText = callOf(fetchMock).body.contents?.[0]?.parts?.[0]?.text ?? '';
    expect(sentText).not.toContain('ana@acme.com');
    expect(sentText).not.toContain('4111.1111.1111.1111');
    expect(sentText).not.toContain('Maria');
    expect(sentText).toContain('[EMAIL]');
    expect(sentText).toContain('[NUMERO]');
    expect(sentText).toContain('[NOME]');
    expect(sentText.match(/<\/conteudo>/g)).toHaveLength(1);
  });
});

describe('OpenAI-compatible', () => {
  it('sends a bearer key to the configured base URL with a strict JSON schema', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        openai({ draft: 'Olá, consumidor.', moderationStatus: 'NONE', moderationWarnings: [] }),
      );
    const config = aiConfig('openai', { baseUrl: 'http://localhost:1234/v1', model: 'm' });
    const { client } = guarded(createAiClient(config, fetchMock));

    expect(await client.replyDraft(CONTEXT, 'FORMAL')).toStrictEqual({
      draft: 'Olá, consumidor.',
      moderation: { status: 'NONE', warnings: [] },
    });
    const call = callOf(fetchMock);
    expect(call.url).toBe('http://localhost:1234/v1/chat/completions');
    expect(call.headers.get('authorization')).toBe(`Bearer ${KEY}`);
    expect(call.body.model).toBe('m');
    expect(call.body.response_format?.json_schema.strict).toBe(true);
    expect(call.body.messages?.[0]?.content).toMatch(/formal/);
  });

  it('drops a category the company does not offer', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        openai({ ...ASSIST_OUTPUT, suggestedCategoryId: '9d1f4a6e-2b3c-4d5e-8f70-1a2b3c4d5e6f' }),
      );
    const { client } = guarded(createAiClient(aiConfig('openai'), fetchMock));
    const result = await client.complaintAssist({
      problem: 'x',
      request: undefined,
      categories: [CATEGORY],
    });
    expect(result.suggestedCategoryId).toBeNull();
    expect(result.suggestedCategoryName).toBeNull();

    fetchMock.mockResolvedValue(openai({ ...ASSIST_OUTPUT, suggestedCategoryId: 'not-an-id' }));
    expect(
      (await client.complaintAssist({ problem: 'x', request: undefined, categories: [CATEGORY] }))
        .suggestedCategoryId,
    ).toBeNull();
  });
});

describe('Anthropic', () => {
  it('sends x-api-key and anthropic-version headers, redacts PII, and parses structured output', async () => {
    const fetchMock = vi.fn().mockResolvedValue(anthropic(ASSIST_OUTPUT));
    const { client } = guarded(createAiClient(aiConfig('anthropic'), fetchMock));

    const result = await client.complaintAssist({
      problem: 'Fui cobrado 2x, Maria Silva CPF 123.456.789-09',
      request: undefined,
      categories: [CATEGORY],
      knownNames: ['Maria Silva'],
    });

    const call = callOf(fetchMock);
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    expect(call.url).not.toContain(KEY);
    expect(call.headers.get('x-api-key')).toBe(KEY);
    expect(call.headers.get('anthropic-version')).toBe('2023-06-01');
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
    expect(call.body.model).toBe('claude-haiku-4-5');
    expect(call.body.max_tokens).toBe(4096);
    expect(call.body.system).toMatch(/consumidor/);
    expect(call.body.messages?.[0]?.role).toBe('user');
    expect(call.body.output_config?.format.type).toBe('json_schema');

    const prompt = JSON.stringify(call.body);
    expect(prompt).not.toContain('123.456.789-09');
    expect(prompt).not.toContain('Maria');
    expect(prompt).toContain('[CPF]');
    expect(prompt).toContain('[NOME]');
    expect(result).toMatchObject({
      improvedProblem: ASSIST_OUTPUT.improvedProblem,
      suggestedCategoryId: CATEGORY.id,
      suggestedCategoryName: 'Cobrança',
      suggestedTicketType: 'RECLAMACAO',
    });
  });

  it('normalizes a trailing /v1 on the base URL and forwards a custom model', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      anthropic({
        summary: 'Resumo.',
        keyPoints: ['Ponto'],
        suggestedNextStep: 'Responder.',
        sentiment: 'CALM',
      }),
    );
    const config = aiConfig('anthropic', {
      baseUrl: 'http://localhost:1234/v1',
      model: 'claude-haiku-4-5-20251001',
    });
    const { client } = guarded(createAiClient(config, fetchMock));

    expect(await client.summarize(CONTEXT)).toStrictEqual({
      summary: 'Resumo.',
      keyPoints: ['Ponto'],
      suggestedNextStep: 'Responder.',
      sentiment: 'CALM',
    });
    const call = callOf(fetchMock);
    expect(call.url).toBe('http://localhost:1234/v1/messages');
    expect(call.body.model).toBe('claude-haiku-4-5-20251001');
  });

  it.each([
    [
      'non-text content blocks',
      () => Promise.resolve(json({ content: [{ type: 'thinking', thinking: '...' }] })),
      'invalid_output',
    ],
    [
      'bad JSON text',
      () => Promise.resolve(json({ content: [{ type: 'text', text: '{' }] })),
      'invalid_output',
    ],
    ['an HTTP error status', () => Promise.resolve(json({ error: 'quota' }, 429)), 'http'],
  ])(
    'turns %s into a 503 and logs only the reason without leaking the key',
    async (_name, respond, reason) => {
      const fetchMock = vi.fn().mockImplementation(respond);
      const { client, failures } = guarded(createAiClient(aiConfig('anthropic'), fetchMock));

      expect(
        await statusOf(
          client.complaintAssist({ problem: 'x', request: undefined, categories: [CATEGORY] }),
        ),
      ).toBe(503);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toMatchObject({ provider: 'anthropic', reason });
      expect(JSON.stringify(failures)).not.toContain(KEY);
    },
  );
});

describe('failures', () => {
  const input = { problem: 'x', request: undefined, categories: [CATEGORY] };

  it.each([
    ['an upstream error status', () => Promise.resolve(json({ error: 'quota' }, 429)), 'http'],
    ['a network failure', () => Promise.reject(new TypeError('fetch failed')), 'network'],
    [
      'a timeout',
      () => Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' })),
      'timeout',
    ],
    ['output outside the schema', () => Promise.resolve(gemini({ nope: true })), 'invalid_output'],
    [
      'a body that is not JSON',
      () => Promise.resolve(json({ candidates: [{ content: { parts: [{ text: '{' }] } }] })),
      'invalid_output',
    ],
  ])('turns %s into a 503 and logs only the reason', async (_name, respond, reason) => {
    const fetchMock = vi.fn().mockImplementation(respond);
    const { client, failures } = guarded(createAiClient(aiConfig('gemini'), fetchMock));

    expect(await statusOf(client.complaintAssist(input))).toBe(503);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ provider: 'gemini', reason });
    expect(JSON.stringify(failures)).not.toContain(KEY);
  });

  it('aborts a provider that never answers', async () => {
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        }),
    );
    const config = aiConfig('openai', { timeoutMs: 20 });
    const { client, failures } = guarded(createAiClient(config, fetchMock as typeof fetch));

    expect(await statusOf(client.summarize(CONTEXT))).toBe(503);
    expect(failures[0]?.reason).toBe('timeout');
  });

  it('answers 503 when assistance is disabled, and checks fakes against the contracts', async () => {
    const disabled = guarded(createAiClient({ provider: 'disabled' }));
    expect(disabled.client.enabled).toBe(false);
    expect(await statusOf(disabled.client.summarize(CONTEXT))).toBe(503);
    expect(disabled.failures).toHaveLength(0);

    const broken = guarded({
      ...mockAiClient(),
      summarize: () => Promise.resolve({ summary: 1 } as never),
    });
    expect(await statusOf(broken.client.summarize(CONTEXT))).toBe(503);
    expect(broken.failures).toStrictEqual([{ provider: 'mock', reason: 'invalid_output' }]);
  });
});
