// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComplaintAssistResponse } from '@residencia/contracts';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyRegistration } from '@/features/tickets/registration/state';
import { ApiRequestError } from '@/lib/api/client';

import { getAiStatus, requestComplaintAssist } from '../api';
import { ComplaintAssistant } from './complaint-assistant';

vi.mock('../api', () => ({
  getAiStatus: vi.fn(),
  requestComplaintAssist: vi.fn(),
  requestTicketSummary: vi.fn(),
  requestReplyDraft: vi.fn(),
}));

const CATEGORY_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

const SUGGESTION: ComplaintAssistResponse = {
  improvedProblem: 'Fui cobrado duas vezes pela mesma compra.',
  improvedRequest: 'Quero o estorno.',
  suggestedCategoryId: CATEGORY_ID,
  suggestedCategoryName: 'Cobrança indevida',
  suggestedTicketType: 'RECLAMACAO',
  moderation: { status: 'NONE', warnings: [] },
  notes: ['Informe quando o problema aconteceu (data aproximada).'],
};

function renderAssistant(problem = 'fui cobrado 2x', proposedSolution = 'estorno') {
  const onApply = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Harness() {
    const [optedOut, setOptedOut] = useState(false);
    return (
      <ComplaintAssistant
        values={{ ...emptyRegistration, problem, proposedSolution }}
        optedOut={optedOut}
        onOptOutChange={setOptedOut}
        onApply={onApply}
      />
    );
  }
  render(
    <QueryClientProvider client={queryClient}>
      <Harness />
    </QueryClientProvider>,
  );
  return { onApply };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAiStatus).mockResolvedValue({ enabled: true, provider: 'mock' });
  vi.mocked(requestComplaintAssist).mockResolvedValue(SUGGESTION);
});

afterEach(cleanup);

const reviewButton = () => screen.findByRole('button', { name: 'Revisar com IA' });

describe('ComplaintAssistant', () => {
  it('renders nothing when assistance is off', async () => {
    vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
    renderAssistant();
    await vi.waitFor(() => expect(getAiStatus).toHaveBeenCalled());
    expect(screen.queryByText('Assistente de IA (opcional)')).toBeNull();
  });

  it('asks nothing until the consumer opts in, then previews without changing the form', async () => {
    const user = userEvent.setup();
    const { onApply } = renderAssistant();
    await user.click(await reviewButton());

    expect(requestComplaintAssist).toHaveBeenCalledWith({
      problem: 'fui cobrado 2x',
      request: 'estorno',
    });
    expect(await screen.findByText(SUGGESTION.improvedProblem)).toBeTruthy();
    expect(screen.getByText('Quero o estorno.')).toBeTruthy();
    expect(screen.getByText(SUGGESTION.notes[0]!)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('applies the text and the classification only on their own buttons', async () => {
    const user = userEvent.setup();
    const { onApply } = renderAssistant();
    await user.click(await reviewButton());

    await user.click(await screen.findByRole('button', { name: 'Aplicar sugestão' }));
    expect(onApply).toHaveBeenLastCalledWith({
      problem: SUGGESTION.improvedProblem,
      proposedSolution: 'Quero o estorno.',
    });
    expect(screen.getByText('Sugestão aplicada. Você ainda pode editar o texto.')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Usar categoria e tipo sugeridos' }));
    expect(onApply).toHaveBeenLastCalledWith({ type: 'RECLAMACAO', categoryId: CATEGORY_ID });
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('discards a suggestion', async () => {
    const user = userEvent.setup();
    const { onApply } = renderAssistant();
    await user.click(await reviewButton());
    await user.click(await screen.findByRole('button', { name: 'Descartar' }));

    expect(screen.queryByText(SUGGESTION.improvedProblem)).toBeNull();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('hides the assistant when the consumer opts out', async () => {
    const user = userEvent.setup();
    renderAssistant();
    await reviewButton();
    await user.click(
      screen.getByRole('checkbox', { name: 'Não quero usar o assistente de IA neste registro' }),
    );
    expect(screen.queryByRole('button', { name: 'Revisar com IA' })).toBeNull();
  });

  it('cannot run on an empty problem', async () => {
    renderAssistant('   ');
    expect((await reviewButton()).hasAttribute('disabled')).toBe(true);
  });

  it('shows a blocked verdict and offers no text to apply', async () => {
    const user = userEvent.setup();
    vi.mocked(requestComplaintAssist).mockResolvedValue({
      ...SUGGESTION,
      moderation: { status: 'BLOCKED', warnings: ['O texto contém ameaças ou violência.'] },
    });
    renderAssistant();
    await user.click(await reviewButton());

    expect(await screen.findByText('Relato bloqueado pela moderação')).toBeTruthy();
    expect(screen.getByText('O texto contém ameaças ou violência.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aplicar sugestão' })).toBeNull();
  });

  it('shows a caution with the suggestion still available', async () => {
    const user = userEvent.setup();
    vi.mocked(requestComplaintAssist).mockResolvedValue({
      ...SUGGESTION,
      moderation: { status: 'CAUTION', warnings: ['O texto contém palavras ofensivas.'] },
    });
    renderAssistant();
    await user.click(await reviewButton());

    expect(await screen.findByText('Revise seu relato')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Aplicar sugestão' })).toBeTruthy();
  });

  it('says the form still works when the assistant is unavailable', async () => {
    const user = userEvent.setup();
    vi.mocked(requestComplaintAssist).mockRejectedValue(
      new ApiRequestError(503, { message: 'AI assistance is unavailable', fieldErrors: {} }, ''),
    );
    renderAssistant();
    await user.click(await reviewButton());

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toMatch(/temporariamente indisponível/);
    expect(screen.getByRole('alert').textContent).toMatch(/continuar o registro normalmente/);
  });
});
