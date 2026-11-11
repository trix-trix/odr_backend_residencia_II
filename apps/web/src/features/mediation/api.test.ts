import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AcceptAgreementResponse,
  AgreementResponse,
  MediationList,
  MediationPage,
  MediationResponse,
  NoAgreementResponse,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import {
  acceptMediation,
  answerAgreement,
  closeMediation,
  createAgreement,
  forwardToMediation,
  listMediations,
  listTicketAgreements,
  listTicketMediations,
  recordNoAgreement,
  refuseMediation,
} from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

const TICKET_ID = 't1';
const MEDIATION_ID = 'm1';
const AGREEMENT_ID = 'a1';
const TERMS_HASH = 'a'.repeat(64);

/** The options the last call to `apiRequest` received. */
function sentOptions() {
  return apiRequestMock.mock.calls[0]?.[0] as {
    path: string;
    method?: string;
    query?: Record<string, unknown>;
    body?: unknown;
    schema?: unknown;
  };
}

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('mediation api', () => {
  it('listMediations reads the mediation page without filters by default', async () => {
    await listMediations();

    const options = sentOptions();
    expect(options.path).toBe('/api/mediations');
    expect(options.method).toBeUndefined();
    expect(options.query).toStrictEqual({
      page: undefined,
      pageSize: undefined,
      status: undefined,
    });
    expect(options.schema).toBe(MediationPage);
  });

  it('listMediations forwards the filters the caller set', async () => {
    await listMediations({ page: 2, status: 'IN_PROGRESS' });

    const options = sentOptions();
    expect(options.path).toBe('/api/mediations');
    expect(options.query).toStrictEqual({ page: 2, pageSize: undefined, status: 'IN_PROGRESS' });
  });

  it('listTicketMediations reads the mediations of one chamado', async () => {
    await listTicketMediations(TICKET_ID);

    expect(sentOptions()).toEqual(
      expect.objectContaining({ path: '/api/tickets/t1/mediations', schema: MediationList }),
    );
    expect(sentOptions().method).toBeUndefined();
  });

  it('forwardToMediation posts the note to the ticket mediations route', async () => {
    const body = { note: 'x' };

    await forwardToMediation(TICKET_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/tickets/t1/mediations',
        method: 'POST',
        body,
        schema: MediationResponse,
      }),
    );
  });

  it('acceptMediation posts without a body', async () => {
    await acceptMediation(MEDIATION_ID);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/mediations/m1/accept',
        method: 'POST',
        schema: MediationResponse,
      }),
    );
    expect(sentOptions().body).toBeUndefined();
  });

  it('refuseMediation posts the justification to the refuse route', async () => {
    const body = { justification: 'x' };

    await refuseMediation(MEDIATION_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/mediations/m1/refuse',
        method: 'POST',
        body,
        schema: MediationResponse,
      }),
    );
  });

  it('closeMediation posts the outcome to the close route', async () => {
    const body = { outcome: 'AGREEMENT' as const };

    await closeMediation(MEDIATION_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/mediations/m1/close',
        method: 'POST',
        body,
        schema: MediationResponse,
      }),
    );
  });

  it('listTicketAgreements reads the agreements of one chamado', async () => {
    await listTicketAgreements(TICKET_ID);

    expect(sentOptions().path).toBe('/api/tickets/t1/agreements');
    expect(sentOptions().method).toBeUndefined();
  });

  it('createAgreement posts the terms to the ticket agreements route', async () => {
    const body = {
      terms: 'Termos',
      acceptanceDeadlineAt: '2026-12-01T12:00:00.000Z',
    };

    await createAgreement(TICKET_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/tickets/t1/agreements',
        method: 'POST',
        body,
        schema: AgreementResponse,
      }),
    );
  });

  it('answerAgreement posts the answer with the terms hash', async () => {
    const body = { accepted: true, termsHash: TERMS_HASH };

    await answerAgreement(AGREEMENT_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/agreements/a1/accept',
        method: 'POST',
        body,
        schema: AcceptAgreementResponse,
      }),
    );
  });

  it('recordNoAgreement posts the reason to the no-agreement route', async () => {
    const body = { reason: 'NO_AGREEMENT' as const };

    await recordNoAgreement(TICKET_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/tickets/t1/no-agreement',
        method: 'POST',
        body,
        schema: NoAgreementResponse,
      }),
    );
  });

  it('encodes ids in the path', async () => {
    await acceptMediation('a/b c');

    expect(sentOptions().path).toBe('/api/mediations/a%2Fb%20c/accept');
  });
});
