// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AttachmentResponse } from '@residencia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listTicketAttachments } from '@/features/attachments/api';

import { TicketAttachments } from './ticket-attachments';

vi.mock('@/features/attachments/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/api')>()),
  listTicketAttachments: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const ATTACHMENT_ID = '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43';

function buildAttachment(overrides: Partial<AttachmentResponse> = {}): AttachmentResponse {
  return {
    id: ATTACHMENT_ID,
    ticketId: TICKET_ID,
    messageId: null,
    status: 'READY',
    filename: 'foto.png',
    contentType: 'image/png',
    sizeBytes: 2048,
    sha256: null,
    uploadedByKind: 'CONSUMER',
    uploadedAt: new Date(2026, 9, 5, 14, 30).toISOString(),
    ...overrides,
  };
}

function renderAttachments() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TicketAttachments ticketId={TICKET_ID} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(listTicketAttachments).mockReset();
});

afterEach(cleanup);

describe('TicketAttachments', () => {
  it('says there are no attachments when the list is empty', async () => {
    vi.mocked(listTicketAttachments).mockResolvedValue([]);

    renderAttachments();

    expect(await screen.findByText('Nenhum anexo neste caso.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Anexos' })).toBeTruthy();
  });

  it('shows a ready attachment with its size, date and download link', async () => {
    vi.mocked(listTicketAttachments).mockResolvedValue([buildAttachment()]);

    renderAttachments();

    expect(await screen.findByText('foto.png')).toBeTruthy();
    expect(screen.getByText('2,0 KB · 05/10/2026 14:30')).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Baixar foto.png' });
    expect(link.getAttribute('href')).toBe(
      '/api/attachments/6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43/content',
    );
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('shows a pending attachment as unfinished, without a download link', async () => {
    vi.mocked(listTicketAttachments).mockResolvedValue([buildAttachment({ status: 'PENDING' })]);

    renderAttachments();

    expect(await screen.findByText('Envio não concluído')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows the error in an alert and retries when asked', async () => {
    vi.mocked(listTicketAttachments).mockRejectedValue(new Error('x'));
    const user = userEvent.setup();

    renderAttachments();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Não foi possível carregar os anexos. Use o botão Tentar de novo.',
    );

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(listTicketAttachments).toHaveBeenCalledTimes(2));
  });

  it('marks the list as busy while it loads', () => {
    vi.mocked(listTicketAttachments).mockReturnValue(new Promise(() => {}));

    const { container } = renderAttachments();

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('shows a file name containing markup as literal text', async () => {
    vi.mocked(listTicketAttachments).mockResolvedValue([
      buildAttachment({ filename: '<b>x</b>.png' }),
    ]);

    const { container } = renderAttachments();

    expect(await screen.findByText('<b>x</b>.png')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
  });
});
