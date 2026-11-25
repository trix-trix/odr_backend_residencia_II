// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getAiStatus,
  requestComplaintAssist,
  requestReplyDraft,
  requestTicketSummary,
} from './api';
import { useAiEnabled, useComplaintAssist, useReplyDraft, useTicketSummary } from './queries';

vi.mock('./api', () => ({
  getAiStatus: vi.fn(),
  requestComplaintAssist: vi.fn(),
  requestTicketSummary: vi.fn(),
  requestReplyDraft: vi.fn(),
}));

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.resetAllMocks();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});

afterEach(cleanup);

describe('ai queries', () => {
  it('is enabled only once the API says so', async () => {
    vi.mocked(getAiStatus).mockResolvedValue({ enabled: true, provider: 'mock' });
    const { result } = renderHook(() => useAiEnabled(), { wrapper });
    expect(result.current).toBe(false);
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('stays disabled when the API says it is off or the status fails', async () => {
    vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
    const off = renderHook(() => useAiEnabled(), { wrapper });
    await waitFor(() => expect(vi.mocked(getAiStatus)).toHaveBeenCalled());
    expect(off.result.current).toBe(false);

    queryClient.clear();
    vi.mocked(getAiStatus).mockRejectedValue(new Error('401'));
    const failed = renderHook(() => useAiEnabled(), { wrapper });
    await waitFor(() => expect(vi.mocked(getAiStatus)).toHaveBeenCalledTimes(2));
    expect(failed.result.current).toBe(false);
  });

  it('requests suggestions only when asked', async () => {
    vi.mocked(requestComplaintAssist).mockResolvedValue({} as never);
    vi.mocked(requestTicketSummary).mockResolvedValue({} as never);
    vi.mocked(requestReplyDraft).mockResolvedValue({} as never);
    const assist = renderHook(() => useComplaintAssist(), { wrapper });
    const summary = renderHook(() => useTicketSummary('t1'), { wrapper });
    const draft = renderHook(() => useReplyDraft('t1'), { wrapper });
    expect(requestComplaintAssist).not.toHaveBeenCalled();

    await act(() => assist.result.current.mutateAsync({ problem: 'x' }));
    await act(() => summary.result.current.mutateAsync());
    await act(() => draft.result.current.mutateAsync('OBJECTIVE'));

    expect(requestComplaintAssist).toHaveBeenCalledWith({ problem: 'x' });
    expect(requestTicketSummary).toHaveBeenCalledWith('t1');
    expect(requestReplyDraft).toHaveBeenCalledWith('t1', 'OBJECTIVE');
  });
});
