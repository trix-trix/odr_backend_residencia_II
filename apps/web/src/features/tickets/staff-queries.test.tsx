// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  assignTicket,
  chooseResolutionPath,
  closeTicket,
  prioritizeTicket,
  resolveTicket,
  routeTicket,
} from './api';
import { conversationKeys } from '@/features/conversations/queries';

import {
  ticketKeys,
  useAssignTicket,
  useChooseResolutionPath,
  useCloseTicket,
  usePrioritizeTicket,
  useResolveTicket,
  useRouteTicket,
} from './queries';

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  routeTicket: vi.fn(),
  assignTicket: vi.fn(),
  prioritizeTicket: vi.fn(),
  chooseResolutionPath: vi.fn(),
  resolveTicket: vi.fn(),
  closeTicket: vi.fn(),
}));

const TICKET_ID = 't1';
const SECTOR_ID = '0b7e2a51-3c9d-4e8f-a1b2-6d5c4e3f2a10';
const ASSIGNEE_ID = '9d1c4b72-8e6a-4f3d-b5c0-2a1e7f6d5c94';

/** Stands in for the updated chamado; the hooks never read it. */
const UPDATED = { id: TICKET_ID } as never;

const cases = [
  {
    name: 'useRouteTicket',
    useAction: useRouteTicket,
    api: routeTicket,
    body: { sectorId: SECTOR_ID },
  },
  {
    name: 'useAssignTicket',
    useAction: useAssignTicket,
    api: assignTicket,
    body: { assigneeId: ASSIGNEE_ID },
  },
  {
    name: 'usePrioritizeTicket',
    useAction: usePrioritizeTicket,
    api: prioritizeTicket,
    body: { priority: 'HIGH' },
  },
  {
    name: 'useChooseResolutionPath',
    useAction: useChooseResolutionPath,
    api: chooseResolutionPath,
    body: { path: 'MEDIATION', note: 'Pede mediação' },
  },
  {
    name: 'useResolveTicket',
    useAction: useResolveTicket,
    api: resolveTicket,
    body: { resolutionPath: 'NEGOTIATION', resolution: 'Acordo firmado' },
  },
  {
    name: 'useCloseTicket',
    useAction: useCloseTicket,
    api: closeTicket,
    body: { note: 'Encerrado' },
  },
] as const;

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  for (const { api } of cases) vi.mocked(api).mockReset();
});

afterEach(cleanup);

describe('staff ticket actions', () => {
  it.each(cases)('$name sends the body to the API and refreshes the chamado', async (c) => {
    const apiMock = vi.mocked(c.api);
    apiMock.mockResolvedValue(UPDATED);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => c.useAction(TICKET_ID), { wrapper });
    result.current.mutate(c.body as never);

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiMock.mock.calls[0]?.slice(0, 2)).toEqual([TICKET_ID, c.body]);
    const extra = c.name === 'useChooseResolutionPath' ? 2 : 0;
    expect(invalidate).toHaveBeenCalledTimes(4 + extra);
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ticketKeys.detail(TICKET_ID) }),
    );
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ticketKeys.events(TICKET_ID) }),
    );
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['tickets', 'list'] }),
    );
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ticketKeys.satisfaction(TICKET_ID) }),
    );
  });

  it('useChooseResolutionPath also refreshes the mediations and conversations it can open', async () => {
    vi.mocked(chooseResolutionPath).mockResolvedValue(UPDATED);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useChooseResolutionPath(TICKET_ID), { wrapper });
    result.current.mutate({ path: 'MEDIATION' });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ['mediation'] }));
    expect(invalidate).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: conversationKeys.forTicket(TICKET_ID) }),
    );
  });

  it.each(cases)('$name refreshes nothing when the API fails', async (c) => {
    const apiMock = vi.mocked(c.api);
    apiMock.mockRejectedValue(new Error('falhou'));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => c.useAction(TICKET_ID), { wrapper });
    result.current.mutate(c.body as never);

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
