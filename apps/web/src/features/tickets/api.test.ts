import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SubmitTicketResponse, TicketPage, TicketResponse } from '@residencia/contracts';

import { ApiRequestError, apiRequest } from '@/lib/api/client';

import {
  assignTicket,
  chooseResolutionPath,
  closeTicket,
  createTicket,
  discardDraft,
  getDraft,
  getTicket,
  getTicketByTrackingCode,
  listTicketEvents,
  listTickets,
  prioritizeTicket,
  resolveTicket,
  routeTicket,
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
    const body = {
      type: 'RECLAMACAO' as const,
      categoryId: '8c0d6b1a-2f3e-4a5b-9c7d-1e2f3a4b5c6d',
      problem: 'Produto com defeito',
    };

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
    await getTicketByTrackingCode('  abcd-1234-efgh  ');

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

describe('tickets staff actions', () => {
  const SECTOR_ID = '0b7e2a51-3c9d-4e8f-a1b2-6d5c4e3f2a10';
  const ASSIGNEE_ID = '9d1c4b72-8e6a-4f3d-b5c0-2a1e7f6d5c94';

  const actions = [
    {
      name: 'routeTicket',
      call: (id: string) => routeTicket(id, { sectorId: SECTOR_ID }),
      path: 'route',
      body: { sectorId: SECTOR_ID },
    },
    {
      name: 'assignTicket',
      call: (id: string) => assignTicket(id, { assigneeId: ASSIGNEE_ID }),
      path: 'assign',
      body: { assigneeId: ASSIGNEE_ID },
    },
    {
      name: 'prioritizeTicket',
      call: (id: string) => prioritizeTicket(id, { priority: 'HIGH' }),
      path: 'priority',
      body: { priority: 'HIGH' },
    },
    {
      name: 'chooseResolutionPath',
      call: (id: string) => chooseResolutionPath(id, { path: 'MEDIATION', note: 'Pede mediação' }),
      path: 'resolution-path',
      body: { path: 'MEDIATION', note: 'Pede mediação' },
    },
    {
      name: 'resolveTicket',
      call: (id: string) =>
        resolveTicket(id, { resolutionPath: 'NEGOTIATION', resolution: 'Acordo firmado' }),
      path: 'resolve',
      body: { resolutionPath: 'NEGOTIATION', resolution: 'Acordo firmado' },
    },
    {
      name: 'closeTicket',
      call: (id: string) => closeTicket(id, { note: 'Encerrado' }),
      path: 'close',
      body: { note: 'Encerrado' },
    },
  ] as const;

  it.each(actions)('$name posts to /api/tickets/{id}/$path with its body', async (action) => {
    await action.call(TICKET_ID);

    expect(apiRequestMock).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).toHaveBeenCalledWith({
      path: `/api/tickets/${TICKET_ID}/${action.path}`,
      method: 'POST',
      body: action.body,
      schema: TicketResponse,
    });
  });

  it('encodes the ticket id in the action path', async () => {
    await routeTicket('a/b c', { sectorId: SECTOR_ID });

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/tickets/a%2Fb%20c/route' }),
    );
  });
});
