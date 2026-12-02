import { SubmitTicketResponse, TicketEventList } from '@residencia/contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertEmployee, insertSector } from './support/fixtures';
import { type Browser, type Harness, startHarness } from './support/harness';

/** Which andamento notes a consumer reads, and what staff are told about each. */
describe('andamento note visibility', () => {
  let harness: Harness;
  beforeAll(async () => {
    harness = await startHarness();
  });
  beforeEach(async () => {
    await harness.reset();
  });
  afterAll(async () => {
    await harness.close();
  });

  async function world() {
    const companyId = harness.company.id;
    const sector = await insertSector(harness.db, companyId, 'Atendimento');
    const category = await insertCategory(harness.db, companyId, 'Cobrança');
    const adminRow = await insertEmployee(harness.db, {
      companyId,
      cpf: '20000000004',
      code: 'ADMIN',
      name: 'Admin',
    });
    const admin = await signInEmployee(harness, adminRow.id);
    const consumer = await signInConsumer(harness);
    const filed = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Cobrança em dobro',
    });
    const ticketId = SubmitTicketResponse.parse(filed.json()).ticket.id;
    const act = async (who: Browser, action: string, payload: object) => {
      const response = await who.post(`/api/tickets/${ticketId}/${action}`, payload);
      expect(response.statusCode, `${action}: ${response.body}`).toBe(200);
    };
    await act(admin, 'route', { sectorId: sector.id });
    await act(admin, 'assign', { assigneeId: adminRow.id });
    const events = async (who: Browser) =>
      TicketEventList.parse((await who.get(`/api/tickets/${ticketId}/events`)).json());
    return { admin, consumer, act, events };
  }

  it('hides staff notes from the consumer unless marked public, and tells staff which is which', async () => {
    const w = await world();
    await w.act(w.admin, 'resolution-path', { path: 'NEGOTIATION', note: 'Cliente recorrente' });
    await w.act(w.admin, 'resolve', {
      resolutionPath: 'NEGOTIATION',
      resolution: 'Estornamos a cobrança.',
    });
    await w.act(w.admin, 'reopen', { reason: 'Faltou o comprovante', notePublic: true });

    const forStaff = await w.events(w.admin);
    const byKind = (list: typeof forStaff, kind: string) => list.filter((e) => e.kind === kind);
    expect(byKind(forStaff, 'RESOLUTION_PATH_CHOSEN')[0]).toMatchObject({
      note: 'Cliente recorrente',
      notePublic: false,
    });
    // A routing done by staff is a staff note too, so its sector name stays internal.
    expect(byKind(forStaff, 'ROUTED')[0]).toMatchObject({ note: 'Atendimento', notePublic: false });

    const forConsumer = await w.events(w.consumer);
    expect(forConsumer.map((e) => e.kind)).toStrictEqual(forStaff.map((e) => e.kind));
    expect(byKind(forConsumer, 'RESOLUTION_PATH_CHOSEN')[0]).toMatchObject({
      note: null,
      notePublic: false,
    });
    expect(byKind(forConsumer, 'ROUTED')[0]?.note).toBeNull();
    // The resolution is addressed to the consumer; the reopen note was marked public.
    expect(byKind(forConsumer, 'RESOLVED')[0]).toMatchObject({
      note: 'Estornamos a cobrança.',
      notePublic: true,
    });
    expect(byKind(forConsumer, 'STATUS_CHANGED').at(-1)).toMatchObject({
      note: 'Faltou o comprovante',
      notePublic: true,
    });
  });

  it('always shows the consumer what they wrote', async () => {
    const w = await world();
    await w.act(w.admin, 'resolve', { resolutionPath: 'NEGOTIATION', resolution: 'Feito.' });
    await w.act(w.consumer, 'reopen', { reason: 'Não recebi o estorno' });

    const reopened = (await w.events(w.consumer)).at(-1);
    expect(reopened).toMatchObject({
      kind: 'STATUS_CHANGED',
      note: 'Não recebi o estorno',
      notePublic: true,
    });
  });

  it('keeps a closing note internal by default and shows it when marked public', async () => {
    const w = await world();
    await w.act(w.admin, 'resolve', { resolutionPath: 'NEGOTIATION', resolution: 'Feito.' });
    await w.act(w.admin, 'close', { note: 'Encerrado sem retorno' });
    const closed = (await w.events(w.consumer)).find((e) => e.kind === 'CLOSED');
    expect(closed).toMatchObject({ note: null, notePublic: false });
  });

  it('shows a public closing note to the consumer', async () => {
    const w = await world();
    await w.act(w.admin, 'resolve', { resolutionPath: 'NEGOTIATION', resolution: 'Feito.' });
    await w.act(w.admin, 'close', { note: 'Obrigado pelo contato', notePublic: true });
    const closed = (await w.events(w.consumer)).find((e) => e.kind === 'CLOSED');
    expect(closed).toMatchObject({ note: 'Obrigado pelo contato', notePublic: true });
  });
});
