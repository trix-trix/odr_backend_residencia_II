import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SubmitTicketResponse, TicketPage } from '@residencia/contracts';

import { ApiRequestError, apiRequest } from '@/lib/api/client';

import {
  createTicket,
  discardDraft,
  getDraft,
  getTicket,
  getTicketByTrackingCode,
  listTicketEvents,
  listTickets,
  saveDraft,
} from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

const TICKET_ID = '3f2b8c1e-5d4a-4b7e-9c2f-1a2b3c4d5e6f';

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('tickets api', () => {
  it('createTicket posts the chamado as idempotent and reads the submission', async () => {
    const body = { type: 'RECLAMACAO' as const, problem: 'Produto com defeito' };

    await createTicket(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/tickets',
        method: 'POST',
        body,
        idempotent: true,
        schema: SubmitTicketResponse,
      }),
    );
  });

  it('listTickets sends only the filters the caller set', async () => {
    await listTickets({ status: 'IN_SERVICE', page: 2 });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/tickets', schema: TicketPage }),
    );
    const options = apiRequestMock.mock.calls[0]?.[0] as { query?: Record<string, unknown> };
    expect(Object.keys(options.query ?? {}).sort()).toEqual(['page', 'status']);
    expect(options.query).toEqual({ status: 'IN_SERVICE', page: 2 });
  });

  it('getTicket encodes the id in the path', async () => {
    await getTicket('a b');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/tickets/a%20b' }),
    );
  });

  it('getTicketByTrackingCode reads the by-code route', async () => {
    await getTicketByTrackingCode('ABCD-1234-EFGH');

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/tickets/by-code/ABCD-1234-EFGH' }),
    );
  });

  it('listTicketEvents reads the events of one chamado', async () => {
    await listTicketEvents(TICKET_ID);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: `/api/tickets/${TICKET_ID}/events` }),
    );
  });

  it('getDraft returns null when the API has no draft', async () => {
    apiRequestMock.mockRejectedValueOnce(new ApiRequestError(404, null, 'x'));

    await expect(getDraft()).resolves.toBeNull();
  });

  it('getDraft rethrows any failure other than a missing draft', async () => {
    const failure = new ApiRequestError(500, null, 'x');
    apiRequestMock.mockRejectedValueOnce(failure);

    await expect(getDraft()).rejects.toBe(failure);
  });

  it('saveDraft puts the draft to the current-draft route', async () => {
    const body = { data: { problem: 'Rascunho' } };

    await saveDraft(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/drafts/current', method: 'PUT', body }),
    );
  });

  it('discardDraft deletes the current-draft route', async () => {
    await discardDraft();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/drafts/current', method: 'DELETE' }),
    );
  });
});
