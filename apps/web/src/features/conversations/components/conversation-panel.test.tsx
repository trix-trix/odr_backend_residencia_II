// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConversationResponse, MessageResponse } from '@residencia/contracts';

import { listConversations, listMessages } from '../api';
import { ConversationPanel } from './conversation-panel';

vi.mock('../api', () => ({
  listConversations: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const AT = new Date(2026, 9, 5, 14, 30).toISOString();

const attendance: ConversationResponse = {
  id: '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65',
  ticketId: TICKET_ID,
  type: 'ATTENDANCE',
  openedAt: AT,
  closedAt: null,
};

const mediation: ConversationResponse = {
  id: '9a8b4c77-2b6d-4c5e-8da7-8dbf6e4b3c76',
  ticketId: TICKET_ID,
  type: 'MEDIATION',
  openedAt: AT,
  closedAt: null,
};

function message(conversationId: string, content: string): MessageResponse {
  return {
    id: crypto.randomUUID(),
    conversationId,
    author: { kind: 'EMPLOYEE', id: null, name: null },
    content,
    attachments: [],
    sentAt: AT,
  };
}

const listConversationsMock = vi.mocked(listConversations);
const listMessagesMock = vi.mocked(listMessages);

function renderPanel({ expandable = false } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ConversationPanel ticketId={TICKET_ID} expandable={expandable} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  listMessagesMock.mockImplementation(async (conversationId) => ({
    data: [
      message(
        conversationId,
        conversationId === attendance.id ? 'Mensagem do atendimento' : 'Mensagem da mediação',
      ),
    ],
    nextCursor: null,
  }));
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('ConversationPanel', () => {
  it('shows the messages and the composer of a single conversation', async () => {
    listConversationsMock.mockResolvedValue([attendance]);
    renderPanel();

    expect(await screen.findByText('Mensagem do atendimento')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeTruthy();
    expect(screen.getByText('Aberta em 05/10/2026 14:30')).toBeTruthy();
    const conversationCard = screen.getByRole('region', { name: 'Atendimento' });
    expect(conversationCard.className).toContain('chat-workspace');
    expect(within(conversationCard).getByRole('list', { name: 'Mensagens' }).className).toContain(
      'overflow-y-auto',
    );
    expect(within(conversationCard).getByRole('button', { name: 'Enviar' })).toBeTruthy();
    // One conversation needs no switcher.
    expect(screen.queryByRole('group', { name: 'Tipo de conversa' })).toBeNull();
  });

  it('offers the full view only when asked to', async () => {
    listConversationsMock.mockResolvedValue([attendance]);
    renderPanel();

    expect(await screen.findByText('Mensagem do atendimento')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Abrir conversa em tela cheia' })).toBeNull();
  });

  it('opens the conversation over the window and leaves it with the button or Escape', async () => {
    listConversationsMock.mockResolvedValue([attendance]);
    renderPanel({ expandable: true });

    expect(await screen.findByText('Mensagem do atendimento')).toBeTruthy();
    const workspace = screen.getByRole('region', { name: 'Atendimento' });
    expect(workspace.getAttribute('data-expanded')).toBe('false');

    await userEvent.click(screen.getByRole('button', { name: 'Abrir conversa em tela cheia' }));
    expect(workspace.getAttribute('data-expanded')).toBe('true');
    expect(document.documentElement.style.overflow).toBe('hidden');

    await userEvent.click(screen.getByRole('button', { name: 'Sair da tela cheia' }));
    expect(workspace.getAttribute('data-expanded')).toBe('false');
    expect(document.documentElement.style.overflow).toBe('');

    await userEvent.click(screen.getByRole('button', { name: 'Abrir conversa em tela cheia' }));
    await userEvent.type(screen.getByLabelText('Mensagem'), 'Rascunho');
    await userEvent.keyboard('{Escape}');
    expect(workspace.getAttribute('data-expanded')).toBe('false');
    // The same composer stays mounted, so nothing typed is lost.
    expect(screen.getByRole('textbox', { name: 'Mensagem' })).toHaveProperty('value', 'Rascunho');
  });

  it('says so when the chamado has no conversation yet', async () => {
    listConversationsMock.mockResolvedValue([]);
    renderPanel();

    expect(await screen.findByText('Ainda não há conversa neste caso.')).toBeTruthy();
    expect(listMessagesMock).not.toHaveBeenCalled();
  });

  it('switches between attendance and mediation', async () => {
    listConversationsMock.mockResolvedValue([attendance, mediation]);
    renderPanel();

    expect(await screen.findByText('Mensagem do atendimento')).toBeTruthy();
    const attendanceButton = screen.getByRole('button', { name: 'Atendimento' });
    expect(attendanceButton.getAttribute('aria-pressed')).toBe('true');

    await userEvent.type(screen.getByLabelText('Mensagem'), 'Rascunho do atendimento');
    await userEvent.click(screen.getByRole('button', { name: 'Mediação' }));

    expect(await screen.findByText('Mensagem da mediação')).toBeTruthy();
    expect(screen.getAllByRole('list', { name: 'Mensagens' })).toHaveLength(1);
    expect(screen.getByRole('list', { name: 'Mensagens' }).textContent).not.toContain(
      'Mensagem do atendimento',
    );
    expect(screen.getByRole('textbox', { name: 'Mensagem' })).toHaveProperty('value', '');
    expect(screen.getByRole('button', { name: 'Mediação' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    await userEvent.click(attendanceButton);
    expect(screen.getByRole('textbox', { name: 'Mensagem' })).toHaveProperty(
      'value',
      'Rascunho do atendimento',
    );
  });

  it('closes the composer of a finished conversation', async () => {
    listConversationsMock.mockResolvedValue([{ ...attendance, closedAt: AT }]);
    renderPanel();

    expect(await screen.findByText('Esta conversa foi encerrada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull();
  });

  it('shows the error and tries again', async () => {
    listConversationsMock.mockRejectedValueOnce(new Error('x'));
    listConversationsMock.mockResolvedValue([attendance]);
    renderPanel();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Não foi possível carregar a conversa. Use o botão Tentar de novo.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(listConversationsMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('Mensagem do atendimento')).toBeTruthy();
  });

  it('shows a loading state while the conversations load', () => {
    listConversationsMock.mockReturnValue(new Promise(() => {}));
    renderPanel();

    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });
});
