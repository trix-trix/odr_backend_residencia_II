// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { conversationKeys } from '@/features/conversations/queries';
import { ticketKeys } from '@/features/tickets/queries';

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
import {
  mediationKeys,
  useAcceptMediation,
  useAnswerAgreement,
  useCloseMediation,
  useCreateAgreement,
  useForwardToMediation,
  useMediations,
  useRecordNoAgreement,
  useRefuseMediation,
  useTicketAgreements,
  useTicketMediations,
} from './queries';

vi.mock('./api', () => ({
  acceptMediation: vi.fn(),
  answerAgreement: vi.fn(),
  closeMediation: vi.fn(),
  createAgreement: vi.fn(),
  forwardToMediation: vi.fn(),
  listMediations: vi.fn(),
  listTicketAgreements: vi.fn(),
  listTicketMediations: vi.fn(),
  recordNoAgreement: vi.fn(),
  refuseMediation: vi.fn(),
}));

const TICKET_ID = 't1';

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  vi.clearAllMocks();
});

afterEach(cleanup);

/** Every key a mutation on `t1` has to refresh, as invalidateQueries receives them. */
const REFRESHED_KEYS = [
  { queryKey: mediationKeys.all },
  { queryKey: ticketKeys.detail(TICKET_ID) },
  { queryKey: ticketKeys.events(TICKET_ID) },
  { queryKey: conversationKeys.forTicket(TICKET_ID) },
];

function invalidatedFilters(spy: { mock: { calls: unknown[][] } }) {
  return spy.mock.calls.map((call) => call[0]);
}

describe('mediation queries', () => {
  it('useMediations lists the mediations with the query it was given', async () => {
    vi.mocked(listMediations).mockResolvedValue({
      items: [],
      page: 2,
      pageSize: 20,
      total: 0,
    } as never);

    const { result } = renderHook(() => useMediations({ page: 2 }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listMediations).toHaveBeenCalledWith({ page: 2 });
  });

  it('useTicketMediations lists the mediations of the ticket', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([]);

    const { result } = renderHook(() => useTicketMediations(TICKET_ID), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listTicketMediations).toHaveBeenCalledWith(TICKET_ID);
  });

  it('useTicketMediations does not call the API without a ticket id', () => {
    const { result } = renderHook(() => useTicketMediations(''), { wrapper });

    expect(listTicketMediations).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('useTicketAgreements lists the agreements of the ticket', async () => {
    vi.mocked(listTicketAgreements).mockResolvedValue([]);

    const { result } = renderHook(() => useTicketAgreements(TICKET_ID), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listTicketAgreements).toHaveBeenCalledWith(TICKET_ID);
  });

  it('useTicketAgreements does not call the API without a ticket id', () => {
    const { result } = renderHook(() => useTicketAgreements(''), { wrapper });

    expect(listTicketAgreements).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('useForwardToMediation posts the body to the ticket and refreshes the chamado', async () => {
    const body = { note: 'x' };
    vi.mocked(forwardToMediation).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useForwardToMediation(TICKET_ID), { wrapper });
    await result.current.mutateAsync(body);

    expect(vi.mocked(forwardToMediation).mock.calls[0]?.slice(0, 2)).toEqual([TICKET_ID, body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useAcceptMediation accepts the mediation and refreshes the chamado', async () => {
    vi.mocked(acceptMediation).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useAcceptMediation(TICKET_ID), { wrapper });
    await result.current.mutateAsync('m1');

    expect(vi.mocked(acceptMediation).mock.calls[0]?.slice(0, 1)).toEqual(['m1']);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useRefuseMediation refuses the mediation with its body and refreshes the chamado', async () => {
    const body = { justification: 'x' };
    vi.mocked(refuseMediation).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useRefuseMediation(TICKET_ID), { wrapper });
    await result.current.mutateAsync({ mediationId: 'm1', body });

    expect(vi.mocked(refuseMediation).mock.calls[0]?.slice(0, 2)).toEqual(['m1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useCloseMediation closes the mediation with its body and refreshes the chamado', async () => {
    const body = { outcome: 'NO_AGREEMENT' as const };
    vi.mocked(closeMediation).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCloseMediation(TICKET_ID), { wrapper });
    await result.current.mutateAsync({ mediationId: 'm1', body });

    expect(vi.mocked(closeMediation).mock.calls[0]?.slice(0, 2)).toEqual(['m1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useCreateAgreement creates the agreement on the ticket and refreshes the chamado', async () => {
    const body = { terms: 'Termos', acceptanceDeadlineAt: '2026-12-01T12:00:00.000Z' };
    vi.mocked(createAgreement).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCreateAgreement(TICKET_ID), { wrapper });
    await result.current.mutateAsync(body);

    expect(vi.mocked(createAgreement).mock.calls[0]?.slice(0, 2)).toEqual([TICKET_ID, body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useAnswerAgreement answers the agreement with its body and refreshes the chamado', async () => {
    const body = { accepted: true, termsHash: 'a'.repeat(64) };
    vi.mocked(answerAgreement).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useAnswerAgreement(TICKET_ID), { wrapper });
    await result.current.mutateAsync({ agreementId: 'a1', body });

    expect(vi.mocked(answerAgreement).mock.calls[0]?.slice(0, 2)).toEqual(['a1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });

  it('useRecordNoAgreement records the reason on the ticket and refreshes the chamado', async () => {
    const body = { reason: 'NO_AGREEMENT' as const };
    vi.mocked(recordNoAgreement).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useRecordNoAgreement(TICKET_ID), { wrapper });
    await result.current.mutateAsync(body);

    expect(vi.mocked(recordNoAgreement).mock.calls[0]?.slice(0, 2)).toEqual([TICKET_ID, body]);
    expect(invalidatedFilters(invalidate)).toEqual(expect.arrayContaining(REFRESHED_KEYS));
  });
});
