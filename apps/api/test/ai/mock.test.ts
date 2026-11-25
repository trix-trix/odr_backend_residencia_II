import { describe, expect, it } from 'vitest';

import { mockAiClient, polish } from '../../src/ai/mock';
import { moderate } from '../../src/ai/moderation';
import type { TicketContext } from '../../src/ai/types';

const CATEGORIES = [
  { id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10', name: 'Cobrança indevida', description: null },
  {
    id: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
    name: 'Entrega',
    description: 'Atraso ou extravio de produtos',
  },
  { id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32', name: 'Atendimento', description: null },
];

function context(overrides: Partial<TicketContext> = {}): TicketContext {
  return {
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: null,
    categoryName: 'Cobrança indevida',
    problem: 'Fui cobrado duas vezes pela mesma compra.',
    details: 'A fatura de agosto trouxe a mesma cobrança duas vezes.',
    proposedSolution: 'Quero o estorno da cobrança duplicada.',
    resolutionPath: null,
    createdAt: new Date('2026-10-05T14:30:00Z'),
    events: [{ kind: 'SUBMITTED', actorKind: 'CONSUMER', note: null, occurredAt: new Date() }],
    messages: [],
    mediationStatus: null,
    ...overrides,
  };
}

const ai = mockAiClient();

describe('mock complaint assist', () => {
  it('matches a category by keyword overlap, accents and word forms aside', async () => {
    const result = await ai.complaintAssist({
      problem: 'fui cobrado em dobro na fatura, cobranca indevida',
      request: undefined,
      categories: CATEGORIES,
    });
    expect(result.suggestedCategoryId).toBe(CATEGORIES[0]!.id);
    expect(result.suggestedCategoryName).toBe('Cobrança indevida');
    expect(result.suggestedTicketType).toBe('RECLAMACAO');
  });

  it('uses descriptions too, and suggests nothing when no category fits', async () => {
    const delivery = await ai.complaintAssist({
      problem: 'Meu pedido sofreu extravio e nunca chegou.',
      request: undefined,
      categories: CATEGORIES,
    });
    expect(delivery.suggestedCategoryName).toBe('Entrega');
    const none = await ai.complaintAssist({
      problem: 'Problema genérico qualquer.',
      request: undefined,
      categories: CATEGORIES,
    });
    expect(none.suggestedCategoryId).toBeNull();
    expect(none.suggestedCategoryName).toBeNull();
  });

  it('classifies fraud and harassment as a denúncia', async () => {
    for (const problem of ['Funcionário aplicou um golpe', 'Sofri assédio na loja', 'Há fraude']) {
      const result = await ai.complaintAssist({ problem, request: undefined, categories: [] });
      expect(result.suggestedTicketType).toBe('DENUNCIA');
    }
  });

  it('polishes text without inventing anything, and leaves no request when none was given', async () => {
    const result = await ai.complaintAssist({
      problem: '  fui cobrado DUAS vezes   em agosto !!!  ',
      request: 'quero meu dinheiro de volta',
      categories: CATEGORIES,
    });
    expect(result.improvedProblem).toBe('Fui cobrado DUAS vezes em agosto!');
    expect(result.improvedRequest).toBe('Quero meu dinheiro de volta.');
    expect(result.moderation).toStrictEqual({ status: 'NONE', warnings: [] });
    const bare = await ai.complaintAssist({ problem: 'oi', request: undefined, categories: [] });
    expect(bare.improvedRequest).toBeNull();
    expect(bare.notes).toContain('Diga qual solução você espera da empresa.');
  });

  it('cautions on insults, shouting and personal data, and blocks threats unrewritten', async () => {
    const insult = await ai.complaintAssist({
      problem: 'Empresa de idiota, cobraram errado',
      request: undefined,
      categories: [],
    });
    expect(insult.moderation.status).toBe('CAUTION');
    expect(insult.moderation.warnings[0]).toMatch(/ofensivas/);

    const data = await ai.complaintAssist({
      problem: 'Meu CPF 123.456.789-09 foi usado sem autorização',
      request: undefined,
      categories: [],
    });
    expect(data.moderation.status).toBe('CAUTION');
    expect(data.moderation.warnings.join(' ')).toMatch(/dados pessoais/);

    const threat = await ai.complaintAssist({
      problem: 'se não resolverem vou te matar',
      request: undefined,
      categories: [],
    });
    expect(threat.moderation.status).toBe('BLOCKED');
    expect(threat.improvedProblem).toBe('se não resolverem vou te matar');
  });

  it('never calls the consumer “cliente”', async () => {
    const assist = await ai.complaintAssist({ problem: 'x', request: undefined, categories: [] });
    const summary = await ai.summarize(context());
    const drafts = await Promise.all(
      (['EMPATHETIC', 'FORMAL', 'OBJECTIVE'] as const).map((tone) =>
        ai.replyDraft(context(), tone),
      ),
    );
    const everything = JSON.stringify([assist, summary, drafts]).toLowerCase();
    expect(everything).not.toMatch(/\bcliente/);
  });
});

describe('mock summary and drafts', () => {
  it('summarises the chamado with a next step that follows its state', async () => {
    const result = await ai.summarize(context());
    expect(result.summary).toContain('Cobrança indevida');
    expect(result.summary).toContain('em atendimento');
    expect(result.keyPoints[0]).toBe(
      'Problema relatado: Fui cobrado duas vezes pela mesma compra.',
    );
    expect(result.keyPoints).toContain('O consumidor pede: Quero o estorno da cobrança duplicada.');
    expect(result.suggestedNextStep).toMatch(/primeira resposta/);
    expect(result.sentiment).toBe('CALM');

    const waiting = await ai.summarize(
      context({
        messages: [{ authorKind: 'CONSUMER', content: 'Alguma novidade?', sentAt: new Date() }],
      }),
    );
    expect(waiting.suggestedNextStep).toBe('Responder à última mensagem do consumidor.');
    expect((await ai.summarize(context({ status: 'SUBMITTED' }))).suggestedNextStep).toMatch(
      /triagem/,
    );
    expect((await ai.summarize(context({ status: 'CLOSED' }))).suggestedNextStep).toMatch(
      /encerrado/,
    );
  });

  it('reads urgency and frustration from what the consumer wrote', async () => {
    expect(
      (await ai.summarize(context({ problem: 'Preciso resolver hoje, é urgente' }))).sentiment,
    ).toBe('URGENT');
    expect((await ai.summarize(context({ priority: 'HIGH' }))).sentiment).toBe('URGENT');
    expect((await ai.summarize(context({ problem: 'Um absurdo, descaso total' }))).sentiment).toBe(
      'FRUSTRATED',
    );
  });

  it('drafts a reply in each tone, about this chamado', async () => {
    const empathetic = await ai.replyDraft(context(), 'EMPATHETIC');
    expect(empathetic.draft).toMatch(/^Olá! Sentimos muito/);
    expect(empathetic.draft).toContain('“Fui cobrado duas vezes pela mesma compra”');
    expect(empathetic.moderation.status).toBe('NONE');
    expect((await ai.replyDraft(context(), 'FORMAL')).draft).toMatch(
      /^Prezado\(a\) consumidor\(a\)/,
    );
    const objective = await ai.replyDraft(context({ type: 'DENUNCIA' }), 'OBJECTIVE');
    expect(objective.draft).toMatch(/^Olá\. Recebemos sua denúncia/);
  });

  it('flags a draft when the consumer used sensitive language', async () => {
    const result = await ai.replyDraft(
      context({ problem: 'Bando de ladroes, vou processar' }),
      'FORMAL',
    );
    expect(result.moderation.status).toBe('CAUTION');
  });
});

describe('helpers', () => {
  it('lowers shouting and ends sentences', () => {
    expect(polish('NÃO RECEBI O PRODUTO ATÉ AGORA', 255)).toBe('Não recebi o produto até agora.');
    expect(polish('a'.repeat(300), 255)).toHaveLength(255);
  });

  it('cautions on all-caps text', () => {
    expect(moderate('NÃO RECEBI O PRODUTO ATÉ AGORA').status).toBe('CAUTION');
  });
});
