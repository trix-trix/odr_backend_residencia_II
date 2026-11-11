// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listTicketAttachments } from '@/features/attachments/api';

import { useTicketAttachments } from './queries';

vi.mock('@/features/attachments/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/api')>()),
  listTicketAttachments: vi.fn(),
}));

const ATTACHMENT = {
  id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  ticketId: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
  messageId: null,
  status: 'READY',
  filename: 'foto.png',
  contentType: 'image/png',
  sizeBytes: 2048,
  sha256: null,
  uploadedByKind: 'CONSUMER',
  uploadedAt: new Date(2026, 9, 5, 14, 30).toISOString(),
} as const;

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listTicketAttachments).mockReset();
});

afterEach(cleanup);

describe('useTicketAttachments', () => {
  it('loads the attachments of the ticket and exposes them', async () => {
    vi.mocked(listTicketAttachments).mockResolvedValue([ATTACHMENT]);

    const { result } = renderHook(() => useTicketAttachments('t1'), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listTicketAttachments).toHaveBeenCalledWith('t1');
    expect(result.current.data).toEqual([ATTACHMENT]);
  });

  it('does not call the API without a ticket id', () => {
    const { result } = renderHook(() => useTicketAttachments(''), { wrapper });

    expect(listTicketAttachments).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });
});
