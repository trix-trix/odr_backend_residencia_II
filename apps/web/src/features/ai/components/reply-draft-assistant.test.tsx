// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAiStatus, requestReplyDraft } from '../api';
import { ReplyDraftAssistant } from './reply-draft-assistant';

vi.mock('../api', () => ({
  getAiStatus: vi.fn(),
  requestComplaintAssist: vi.fn(),
  requestTicketSummary: vi.fn(),
  requestReplyDraft: vi.fn(),
}));

function renderAssistant() {
  const onInsert = vi.fn();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ReplyDraftAssistant ticketId="t1" onInsert={onInsert} />
    </QueryClientProvider>,
  );
  return { onInsert };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getAiStatus).mockResolvedValue({ enabled: true, provider: 'mock' });
  vi.mocked(requestReplyDraft).mockResolvedValue({
    draft: 'Prezado(a) consumidor(a), recebemos sua manifestação.',
    moderation: { status: 'NONE', warnings: [] },
  });
});

afterEach(cleanup);

describe('ReplyDraftAssistant', () => {
  it('renders nothing when assistance is off', async () => {
    vi.mocked(getAiStatus).mockResolvedValue({ enabled: false, provider: 'disabled' });
    renderAssistant();
    await vi.waitFor(() => expect(getAiStatus).toHaveBeenCalled());
    expect(screen.queryByText('Rascunho assistido por IA')).toBeNull();
  });

  it('offers the three tones and drafts in the chosen one', async () => {
    const user = userEvent.setup();
    const { onInsert } = renderAssistant();
    const tone = await screen.findByLabelText('Tom da resposta');
    expect(
      Array.from((tone as HTMLSelectElement).options).map((option) => option.textContent),
    ).toStrictEqual(['Empático', 'Formal', 'Objetivo']);

    await user.selectOptions(tone, 'FORMAL');
    await user.click(screen.getByRole('button', { name: 'Gerar rascunho' }));

    expect(requestReplyDraft).toHaveBeenCalledWith('t1', 'FORMAL');
    expect(await screen.findByLabelText('Rascunho gerado')).toBeTruthy();
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('puts the draft in the reply field only when asked', async () => {
    const user = userEvent.setup();
    const { onInsert } = renderAssistant();
    await user.click(await screen.findByRole('button', { name: 'Gerar rascunho' }));
    await user.click(await screen.findByRole('button', { name: 'Usar no campo de resposta' }));

    expect(onInsert).toHaveBeenCalledWith('Prezado(a) consumidor(a), recebemos sua manifestação.');
    expect(screen.getByText(/Revise e edite antes de enviar/)).toBeTruthy();
  });

  it('shows the moderation and refuses to insert a blocked draft', async () => {
    const user = userEvent.setup();
    vi.mocked(requestReplyDraft).mockResolvedValue({
      draft: 'Texto inadequado.',
      moderation: { status: 'BLOCKED', warnings: ['O texto contém ameaças ou violência.'] },
    });
    renderAssistant();
    await user.click(await screen.findByRole('button', { name: 'Gerar rascunho' }));

    expect(await screen.findByText('Rascunho bloqueado')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Usar no campo de resposta' }).hasAttribute('disabled'),
    ).toBe(true);
  });

  it('discards a draft', async () => {
    const user = userEvent.setup();
    renderAssistant();
    await user.click(await screen.findByRole('button', { name: 'Gerar rascunho' }));
    await user.click(await screen.findByRole('button', { name: 'Descartar' }));
    expect(screen.queryByLabelText('Rascunho gerado')).toBeNull();
  });
});
