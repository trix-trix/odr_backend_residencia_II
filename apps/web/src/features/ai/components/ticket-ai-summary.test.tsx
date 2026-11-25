// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAiStatus, requestTicketSummary } from '../api';
import { TicketAiSummary } from './ticket-ai-summary';

vi.mock('../api', () => ({
  getAiStatus: vi.fn(),
  requestComplaintAssist: vi.fn(),
  requestTicketSummary: vi.fn(),
  requestReplyDraft: vi.fn(),
}));

function renderSummary() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <TicketAiSummary ticketId="t1" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAiStatus).mockResolvedValue({ enabled: true, provider: 'mock' });
});

afterEach(cleanup);

describe('TicketAiSummary', () => {
  it('renders nothing when assistance is off', async () => {
    vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
    renderSummary();
    await vi.waitFor(() => expect(getAiStatus).toHaveBeenCalled());
    expect(screen.queryByText('Resumo assistido por IA')).toBeNull();
  });

  it('generates a summary on demand, with the review notice', async () => {
    const user = userEvent.setup();
    vi.mocked(requestTicketSummary).mockResolvedValue({
      summary: 'Reclamação sobre cobrança em dobro.',
      keyPoints: ['O consumidor pede o estorno.'],
      suggestedNextStep: 'Responder ao consumidor.',
      sentiment: 'FRUSTRATED',
    });
    renderSummary();

    expect(await screen.findByRole('heading', { name: 'Resumo assistido por IA' })).toBeTruthy();
    expect(requestTicketSummary).not.toHaveBeenCalled();
    expect(screen.getByText(/Pode conter erros: revise antes de usar/)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Gerar resumo' }));

    expect(await screen.findByText('Reclamação sobre cobrança em dobro.')).toBeTruthy();
    expect(screen.getByText('O consumidor pede o estorno.')).toBeTruthy();
    expect(screen.getByText('Responder ao consumidor.')).toBeTruthy();
    expect(screen.getByText('Sentimento do consumidor: Frustrado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Gerar novamente' })).toBeTruthy();
    expect(requestTicketSummary).toHaveBeenCalledWith('t1');
  });

  it('reports a failure without breaking the page', async () => {
    const user = userEvent.setup();
    vi.mocked(requestTicketSummary).mockRejectedValue(new Error('offline'));
    renderSummary();
    await user.click(await screen.findByRole('button', { name: 'Gerar resumo' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Não foi possível gerar o resumo agora. Tente novamente em instantes.',
    );
  });
});
