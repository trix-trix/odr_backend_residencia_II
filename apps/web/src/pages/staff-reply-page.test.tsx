// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type {
  AccountResponse,
  AuthSessionResponse,
  ConversationResponse,
  MessageResponse,
  TicketEventResponse,
  TicketResponse,
} from '@residencia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { uploadMessageAttachment } from '@/features/attachments/api';
import { listConversations, listMessages, sendMessage } from '@/features/conversations/api';
import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

vi.mock('@/features/conversations/api', () => ({
  listConversations: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
}));
vi.mock('@/features/attachments/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/attachments/api')>()),
  uploadMessageAttachment: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const CONVERSATION_ID = '8e7f3b66-1a5c-4b4d-8fc6-7cae5d3a2b65';
const MESSAGE_ID = '7d6e2a55-0f4b-4a3c-9eb5-6b9d4c2f1a54';
const EMPLOYEE_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const AT = new Date(2026, 9, 5, 14, 30).toISOString();

const employee: AccountResponse = {
  id: EMPLOYEE_ID,
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'SECTOR',
  role: {
    id: '9d1f4a6e-2b3c-4d5e-8f70-1a2b3c4d5e6f',
    code: null,
    name: 'Atendente',
    scope: 'SECTOR',
    permissions: ['TICKET_RESPOND'],
  },
  permissions: ['TICKET_RESPOND'],
};

const session: AuthSessionResponse = {
  authenticated: true,
  account: employee,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const ticket: TicketResponse = {
  id: TICKET_ID,
  trackingCode: 'K7QM-4TXP-92HD',
  type: 'RECLAMACAO',
  status: 'IN_SERVICE',
  priority: null,
  problem: 'Cobrança duplicada',
  categoryId: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  categoryName: 'Cobrança indevida',
  sectorId: null,
  assigneeId: EMPLOYEE_ID,
  createdAt: AT,
  updatedAt: AT,
  firstResponseDueAt: AT,
  firstRespondedAt: null,
  consumerReplyDueAt: null,
  slaStatus: 'ON_TRACK',
  details: 'Duas cobranças na fatura.',
  incidentDate: null,
  involved: null,
  proposedSolution: null,
  resolutionPath: null,
  resolution: null,
  resolvedAt: null,
  closedAt: null,
  sectorName: null,
  assignee: { kind: 'EMPLOYEE', id: EMPLOYEE_ID, name: employee.name },
};

const events: TicketEventResponse[] = [
  {
    id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    ticketId: TICKET_ID,
    kind: 'SUBMITTED',
    actor: {
      kind: 'CONSUMER',
      id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
      name: 'Ana Souza',
    },
    note: null,
    notePublic: false,
    occurredAt: AT,
  },
];

const conversation: ConversationResponse = {
  id: CONVERSATION_ID,
  ticketId: TICKET_ID,
  type: 'ATTENDANCE',
  openedAt: AT,
  closedAt: null,
};

const sentMessage: MessageResponse = {
  id: MESSAGE_ID,
  conversationId: CONVERSATION_ID,
  author: { kind: 'EMPLOYEE', id: EMPLOYEE_ID, name: employee.name },
  content: 'Estamos analisando o caso.',
  attachments: [],
  sentAt: AT,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderReplyPage({
  aiEnabled = false,
  basepath = '',
}: { aiEnabled?: boolean; basepath?: string } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/auth/session') return json(session);
      if (url === '/api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url === '/api/ai/status') {
        return json({ enabled: aiEnabled, provider: aiEnabled ? 'mock' : 'disabled' });
      }
      if (url === `/api/tickets/${TICKET_ID}/ai/reply-draft`) {
        return json({
          draft: 'Prezado(a) consumidor(a), seu caso está em análise.',
          moderation: { status: 'NONE', warnings: [] },
        });
      }
      if (url === `/api/tickets/${TICKET_ID}/events`) return json(events);
      if (url === `/api/tickets/${TICKET_ID}`) return json(ticket);
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: [`${basepath}/atendimentos/${TICKET_ID}/responder`] }),
    basepath,
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.mocked(listConversations).mockReset().mockResolvedValue([conversation]);
  vi.mocked(listMessages).mockResolvedValue({ data: [], nextCursor: null });
  vi.mocked(sendMessage).mockReset().mockResolvedValue(sentMessage);
  vi.mocked(uploadMessageAttachment)
    .mockReset()
    .mockResolvedValue({} as never);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  resetCsrfToken();
});

describe('StaffReplyPage', () => {
  it('shows the protocol, available consumer name, subject, character count and attachment limits', async () => {
    renderReplyPage();

    expect(
      await screen.findByRole(
        'heading',
        { name: 'Responder atendimento #K7QM-4TXP-92HD' },
        { timeout: 3500 },
      ),
    ).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'Ana Souza' })).toBeTruthy();
    expect(screen.getByText('AS')).toBeTruthy();
    expect(screen.getByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByLabelText('Escreva sua resposta')).toBeTruthy();
    expect(screen.getByText('0 de 5000 caracteres')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Ações da mensagem' }));
    expect(await screen.findByText(/até 20 arquivos de 10,0 MB cada/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar resposta' })).toBeTruthy();
  });

  it('returns from a direct company URL by keyboard and keeps the draft in the ticket conversation', async () => {
    const user = userEvent.setup();
    const basepath = '/e/acme';
    const router = renderReplyPage({ basepath });
    const replyField = await screen.findByRole('textbox', { name: 'Escreva sua resposta' });
    await user.type(replyField, 'Rascunho para este atendimento');

    const back = screen.getByRole('link', { name: 'Voltar ao atendimento' });
    const title = screen.getByRole('heading', { name: /Responder atendimento/ });
    expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(back.getAttribute('href')).toBe(`${basepath}/reclamacoes/${TICKET_ID}`);
    back.focus();
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(router.history.location.pathname).toBe(`${basepath}/reclamacoes/${TICKET_ID}`),
    );
    await user.click(await screen.findByRole('tab', { name: 'Conversa' }));
    expect(await screen.findByRole('textbox', { name: 'Mensagem' })).toHaveProperty(
      'value',
      'Rascunho para este atendimento',
    );
    await user.click(screen.getByRole('link', { name: 'Responder' }));
    expect(await screen.findByRole('textbox', { name: 'Escreva sua resposta' })).toHaveProperty(
      'value',
      'Rascunho para este atendimento',
    );
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('returns to the matching ticket without sending when cancelled', async () => {
    const user = userEvent.setup();
    const router = renderReplyPage();

    await user.click(await screen.findByRole('button', { name: 'Cancelar' }, { timeout: 3500 }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/reclamacoes/${TICKET_ID}`));
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('does not show success until the message request has completed', async () => {
    const user = userEvent.setup();
    let resolveSend: (value: MessageResponse) => void = () => {};
    vi.mocked(sendMessage).mockReturnValue(
      new Promise((resolve) => {
        resolveSend = resolve;
      }),
    );
    renderReplyPage();

    await user.type(await screen.findByLabelText('Escreva sua resposta'), 'Vamos analisar.');
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));

    expect(await screen.findByRole('button', { name: 'Enviando…' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Resposta enviada' })).toBeNull();

    resolveSend(sentMessage);
    expect(await screen.findByRole('heading', { name: 'Resposta enviada' })).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Voltar ao atendimento' }));
    await user.click(await screen.findByRole('tab', { name: 'Conversa' }));
    expect(await screen.findByRole('textbox', { name: 'Mensagem' })).toHaveProperty('value', '');
  });

  it('keeps the response form and reports an API send failure', async () => {
    const user = userEvent.setup();
    vi.mocked(sendMessage).mockRejectedValueOnce(new Error('Falha temporária'));
    renderReplyPage();

    await user.type(await screen.findByLabelText('Escreva sua resposta'), 'Vamos analisar.');
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Resposta enviada' })).toBeNull();
    expect(screen.getByLabelText('Escreva sua resposta')).toHaveProperty(
      'value',
      'Vamos analisar.',
    );
    expect(uploadMessageAttachment).not.toHaveBeenCalled();
  });

  it('shows confirmation only after the selected attachment has been uploaded', async () => {
    const user = userEvent.setup();
    vi.mocked(uploadMessageAttachment)
      .mockRejectedValueOnce(new Error('Falha no upload'))
      .mockResolvedValueOnce({} as never);
    renderReplyPage();

    await user.click(await screen.findByRole('button', { name: 'Ações da mensagem' }));
    await user.upload(
      await screen.findByLabelText('Anexar arquivos'),
      new File(['comprovante'], 'comprovante.pdf', { type: 'application/pdf' }),
    );
    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Escreva sua resposta'), 'Vamos analisar.');
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));

    expect(await screen.findByText(/A mensagem foi enviada, mas 1 anexo/)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Resposta enviada' })).toBeNull();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(uploadMessageAttachment).toHaveBeenCalledWith(
      MESSAGE_ID,
      expect.objectContaining({ name: 'comprovante.pdf' }),
    );
    expect(vi.mocked(sendMessage).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(uploadMessageAttachment).mock.invocationCallOrder[0] ?? 0,
    );

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('heading', { name: 'Resposta enviada' })).toBeTruthy();
    expect(
      screen.getByText('O consumidor foi notificado no sistema sobre a nova resposta.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voltar ao atendimento' }).getAttribute('href')).toBe(
      `/reclamacoes/${TICKET_ID}`,
    );
  });

  it('hides the AI draft when assistance is off', async () => {
    renderReplyPage();
    await screen.findByLabelText('Escreva sua resposta');
    expect(screen.queryByRole('button', { name: 'Assistência por IA' })).toBeNull();
  });

  it('puts an AI draft in the reply field on request and never sends it alone', async () => {
    const user = userEvent.setup();
    renderReplyPage({ aiEnabled: true });
    await user.type(await screen.findByLabelText('Escreva sua resposta'), 'Texto anterior');

    await user.click(screen.getByRole('button', { name: 'Assistência por IA' }));
    await user.selectOptions(await screen.findByLabelText('Tom da resposta'), 'FORMAL');
    await user.click(screen.getByRole('button', { name: 'Gerar rascunho' }));
    await screen.findByLabelText('Rascunho gerado');
    expect(screen.getByLabelText('Escreva sua resposta')).toHaveProperty('value', 'Texto anterior');

    await user.click(screen.getByRole('button', { name: 'Usar no campo de resposta' }));
    expect(screen.getByLabelText('Escreva sua resposta')).toHaveProperty(
      'value',
      'Prezado(a) consumidor(a), seu caso está em análise.',
    );
    expect(sendMessage).not.toHaveBeenCalled();

    // Editing and reopening must preserve the generated draft without sending.
    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Escreva sua resposta'), ' Texto editado.');
    expect(screen.getByLabelText('Escreva sua resposta')).toHaveProperty(
      'value',
      'Prezado(a) consumidor(a), seu caso está em análise. Texto editado.',
    );
    await user.click(screen.getByRole('button', { name: 'Assistência por IA' }));
    await user.click(screen.getByRole('button', { name: 'Usar no campo de resposta' }));
    expect(screen.getByLabelText('Escreva sua resposta')).toHaveProperty(
      'value',
      'Prezado(a) consumidor(a), seu caso está em análise.',
    );
    expect(sendMessage).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    await user.type(screen.getByLabelText('Escreva sua resposta'), ' Obrigada.');
    await user.click(screen.getByRole('button', { name: 'Enviar resposta' }));
    await waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(CONVERSATION_ID, {
        content: 'Prezado(a) consumidor(a), seu caso está em análise. Obrigada.',
      }),
    );
  });
});
