// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  SatisfactionResponse,
  TicketEventResponse,
  TicketResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const TICKET_PATH = `/api/tickets/${TICKET_ID}`;

const conta: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

const autenticado: AuthSessionResponse = {
  authenticated: true,
  account: conta,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const chamado: TicketResponse = {
  id: TICKET_ID,
  trackingCode: 'K7QM-4TXP-92HD',
  type: 'RECLAMACAO',
  status: 'IN_SERVICE',
  priority: null,
  problem: 'Cobrança duplicada',
  categoryId: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  categoryName: 'Cobrança indevida',
  sectorId: null,
  assigneeId: null,
  createdAt: new Date(2026, 9, 5, 14, 30).toISOString(),
  updatedAt: new Date(2026, 9, 5, 14, 30).toISOString(),
  firstResponseDueAt: new Date(2026, 9, 15, 14, 30).toISOString(),
  firstRespondedAt: null,
  consumerReplyDueAt: null,
  slaStatus: 'ON_TRACK',
  details: null,
  incidentDate: null,
  involved: null,
  proposedSolution: null,
  resolutionPath: null,
  resolution: null,
  resolvedAt: null,
  closedAt: null,
  sectorName: null,
  assignee: null,
};

const eventos: TicketEventResponse[] = [
  {
    id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    ticketId: TICKET_ID,
    kind: 'SUBMITTED',
    actor: { kind: 'CONSUMER', id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10', name: null },
    note: null,
    notePublic: false,
    occurredAt: new Date(2026, 9, 5, 14, 30).toISOString(),
  },
];

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers by URL. The events path is checked before the ticket path, which is its prefix. */
function stubServer({
  sessao = autenticado,
  ticket = () => json(chamado),
  eventosDoAtendimento = eventos,
  rotas = {},
}: {
  sessao?: AuthSessionResponse;
  ticket?: () => Response;
  eventosDoAtendimento?: TicketEventResponse[];
  /** Extra answers by exact URL, for the staff and mediation blocks. */
  rotas?: Record<string, (init?: RequestInit) => Response>;
} = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const extra = rotas[url];
    if (extra) return extra(init);
    if (url === '/api/auth/session') return json(sessao);
    if (url === `${TICKET_PATH}/events`) return json(eventosDoAtendimento);
    if (url === TICKET_PATH) return ticket();
    if (url === `${TICKET_PATH}/mediations` || url === `${TICKET_PATH}/agreements`) return json([]);
    if (url.startsWith('/api/tickets?')) {
      return json({ data: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    }
    return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('TicketDetailPage', () => {
  it('shows the chamado heading, tracking code and status', async () => {
    stubServer();
    renderAt(`/reclamacoes/${TICKET_ID}`);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cobrança duplicada' }),
    ).toBeTruthy();
    expect(screen.getByText('K7QM-4TXP-92HD')).toBeTruthy();
    expect(screen.getByText('Em atendimento')).toBeTruthy();
  });

  it('shows the andamento with the events, the consumer named as you', async () => {
    stubServer();
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await userEvent.click(await screen.findByRole('tab', { name: 'Andamento' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Andamento' })).toBeTruthy();
    expect(await screen.findByText('Chamado registrado')).toBeTruthy();
    expect(screen.getByText('Você')).toBeTruthy();
  });

  it('keeps a draft when switching tabs and only loads the consumer chat when opened', async () => {
    const conversationId = '4f0d0f60-1234-4000-8000-000000000001';
    const path = `${TICKET_PATH}/conversations`;
    const fetchMock = stubServer({
      sessao: { ...autenticado, account: { ...conta, permissions: ['TICKET_REPLY'] } },
      rotas: {
        [path]: () =>
          json([
            {
              id: conversationId,
              ticketId: TICKET_ID,
              type: 'ATTENDANCE',
              openedAt: chamado.createdAt,
              closedAt: null,
            },
          ]),
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);
    const conversation = await screen.findByRole('tab', { name: 'Conversa' });
    expect(fetchMock.mock.calls.some(([url]) => url === path)).toBe(false);

    await userEvent.click(conversation);
    await userEvent.type(
      await screen.findByRole('textbox', { name: /Mensagem/ }),
      'Rascunho do consumidor',
    );
    await userEvent.click(screen.getByRole('tab', { name: 'Resumo' }));
    expect(screen.queryByRole('textbox', { name: /Mensagem/ })).toBeNull();
    await userEvent.click(conversation);

    const message = screen.getByRole('textbox', { name: /Mensagem/ }) as HTMLTextAreaElement;
    expect(message.value).toBe('Rascunho do consumidor');
    expect(fetchMock.mock.calls.filter(([url]) => url === path)).toHaveLength(1);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
  });

  it('links back to the list of complaints', async () => {
    stubServer();
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await screen.findByRole('heading', { level: 1, name: 'Cobrança duplicada' });
    const link = within(screen.getByRole('main')).getByRole('link', {
      name: 'Voltar para Minhas reclamações',
    });
    expect(link.getAttribute('href')).toBe('/reclamacoes');
  });

  it('says the chamado was not found on a 404, without revealing whose it is', async () => {
    stubServer({
      ticket: () => json({ message: 'nao encontrado', fieldErrors: {} }, 404),
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    expect(await screen.findByText('Reclamação não encontrada.')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1, name: 'Cobrança duplicada' })).toBeNull();
  });

  it('shows the service error and retries the chamado on "Tentar de novo"', async () => {
    let chamadas = 0;
    const fetchMock = stubServer({
      ticket: () => {
        chamadas += 1;
        return chamadas === 1
          ? json({ message: 'indisponivel', fieldErrors: {} }, 503)
          : json(chamado);
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cobrança duplicada' }),
    ).toBeTruthy();
    const chamadasAoChamado = fetchMock.mock.calls.filter(([url]) => url === TICKET_PATH);
    expect(chamadasAoChamado).toHaveLength(2);
  });

  it('gives staff the triage block and a link back to the queue', async () => {
    const equipe: AccountResponse = {
      ...conta,
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      scope: 'SECTOR',
      permissions: ['TICKET_PRIORITIZE'],
    };
    stubServer({
      sessao: {
        authenticated: true,
        account: equipe,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    expect(await screen.findByRole('heading', { level: 3, name: 'Triagem' })).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Voltar para Atendimentos' }).getAttribute('href')).toBe(
      '/atendimentos',
    );
    expect(main.queryByRole('link', { name: 'Voltar para Minhas reclamações' })).toBeNull();
  });

  it('shows the staff case header, latest update tabs and the response anchor', async () => {
    const equipe: AccountResponse = {
      ...conta,
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      scope: 'SECTOR',
      permissions: ['TICKET_PRIORITIZE', 'TICKET_RESPOND'],
    };
    const reply: TicketEventResponse = {
      id: '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
      ticketId: TICKET_ID,
      kind: 'REPLIED',
      actor: { kind: 'EMPLOYEE', id: equipe.id, name: equipe.name },
      note: null,
      notePublic: false,
      occurredAt: new Date(2026, 9, 6, 9, 15).toISOString(),
    };
    stubServer({
      sessao: {
        authenticated: true,
        account: equipe,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      ticket: () =>
        json({
          ...chamado,
          assigneeId: equipe.id,
          assignee: { kind: 'EMPLOYEE', id: equipe.id, name: equipe.name },
        }),
      eventosDoAtendimento: [
        {
          ...eventos[0],
          actor: { ...eventos[0].actor, name: 'Ana Souza' },
        },
        reply,
      ],
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Atendimento #K7QM-4TXP-92HD',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Em atendimento')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Responder' }).getAttribute('href')).toBe(
      `/atendimentos/${TICKET_ID}/responder`,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Cobrança duplicada' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Última atualização' })).toBeTruthy();
    expect(screen.getByText('Resposta enviada')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Ver mensagem na conversa' }).getAttribute('href'),
    ).toBe('#responder');
    expect(screen.getByRole('heading', { level: 3, name: 'Triagem' })).toBeTruthy();

    const controls = screen.getByRole('complementary', { name: 'Gerenciamento do atendimento' });
    expect(
      controls.closest('[data-conversation-open]')?.getAttribute('data-conversation-open'),
    ).toBe('false');
    await userEvent.click(screen.getByRole('tab', { name: 'Conversa' }));
    expect(
      controls.closest('[data-conversation-open]')?.getAttribute('data-conversation-open'),
    ).toBe('true');
    expect(controls.tabIndex).toBe(0);
    expect(within(controls).queryByRole('heading', { name: 'Resolução' })).toBeNull();
    expect(within(controls).queryByRole('heading', { name: 'Resolver o caso' })).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: 'Resolução' }));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Caminho de resolução' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Resolver o caso' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Encaminhar à mediação' })).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: 'Histórico' }));
    expect(
      controls.closest('[data-conversation-open]')?.getAttribute('data-conversation-open'),
    ).toBe('false');
    expect(await screen.findByRole('heading', { level: 2, name: 'Histórico' })).toBeTruthy();

    await userEvent.click(screen.getByRole('tab', { name: 'Detalhes do cliente' }));
    expect(await screen.findByText('Ana Souza')).toBeTruthy();
  });

  it('shows a consumer no staff block', async () => {
    stubServer();
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await screen.findByRole('heading', { level: 1, name: 'Cobrança duplicada' });
    expect(screen.queryByRole('heading', { name: 'Triagem' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Resolução' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Resumo' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('link', { name: 'Responder' })).toBeNull();
  });

  it('shows the mediation of the chamado to whoever follows it', async () => {
    stubServer({
      rotas: {
        [`${TICKET_PATH}/mediations`]: () =>
          json([
            {
              id: 'a1b2c3d4-0000-4000-8000-000000000001',
              ticketId: TICKET_ID,
              mediatorId: null,
              status: 'FORWARDED',
              refusalJustification: null,
              responseDeadlineAt: null,
              startedAt: null,
              closedAt: null,
              conversationId: null,
            },
          ]),
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await userEvent.click(await screen.findByRole('tab', { name: 'Mediação e acordos' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Mediação' })).toBeTruthy();
    expect(await screen.findByText('Aguardando mediador')).toBeTruthy();
    // A consumer follows the mediation but cannot act on it.
    expect(screen.queryByRole('button', { name: 'Aceitar mediação' })).toBeNull();
  });

  it('lets a consumer answer the satisfaction survey of a resolved chamado', async () => {
    const pendente: SatisfactionResponse = {
      ticketId: TICKET_ID,
      status: 'PENDING',
      score: null,
      comment: null,
      createdAt: new Date(2026, 9, 7, 10, 0).toISOString(),
      answeredAt: null,
    };
    const enviados: unknown[] = [];
    stubServer({
      ticket: () => json({ ...chamado, status: 'RESOLVED' }),
      rotas: {
        '/api/auth/csrf': () => json({ headerName: 'x-csrf-token', token: 'token' }),
        [`${TICKET_PATH}/satisfaction`]: (init) => {
          if (init?.method !== 'POST') return json(pendente);
          enviados.push(JSON.parse(String(init.body)));
          return json({
            ...pendente,
            status: 'ANSWERED',
            score: 5,
            answeredAt: new Date(2026, 9, 8, 11, 0).toISOString(),
          });
        },
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await userEvent.click(await screen.findByRole('radio', { name: 'Nota 5' }));
    await userEvent.click(screen.getByRole('button', { name: 'Enviar avaliação' }));

    expect(await screen.findByText('Obrigado pela sua avaliação.')).toBeTruthy();
    expect(screen.getByText('5 de 5')).toBeTruthy();
    expect(enviados).toEqual([{ score: 5 }]);
  });

  it('shows staff the consumer rating of a resolved chamado, read-only', async () => {
    const equipe: AccountResponse = {
      ...conta,
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      scope: 'SECTOR',
      permissions: ['TICKET_PRIORITIZE'],
    };
    stubServer({
      sessao: { ...autenticado, account: equipe },
      ticket: () => json({ ...chamado, status: 'RESOLVED' }),
      rotas: {
        [`${TICKET_PATH}/satisfaction`]: () =>
          json({
            ticketId: TICKET_ID,
            status: 'ANSWERED',
            score: 4,
            comment: 'Resolveram rápido',
            createdAt: new Date(2026, 9, 7, 10, 0).toISOString(),
            answeredAt: new Date(2026, 9, 8, 11, 0).toISOString(),
          }),
      },
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    expect(await screen.findByText('4 de 5')).toBeTruthy();
    const pesquisa = within(screen.getByRole('region', { name: 'Pesquisa de satisfação' }));
    expect(pesquisa.getByText('Resolveram rápido')).toBeTruthy();
    expect(pesquisa.queryByRole('radio')).toBeNull();
    expect(pesquisa.queryByRole('button')).toBeNull();
    expect(pesquisa.queryByText('Obrigado pela sua avaliação.')).toBeNull();
  });

  it('sends a visitor without a session to sign in', async () => {
    stubServer({ sessao: visitante });
    const router = renderAt(`/reclamacoes/${TICKET_ID}`);

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
  });

  it('offers staff an on-demand AI summary when assistance is on, and never to the consumer', async () => {
    const equipe: AccountResponse = {
      ...conta,
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      scope: 'SECTOR',
      permissions: ['TICKET_RESPOND'],
    };
    const rotas = {
      '/api/ai/status': () => json({ enabled: true, provider: 'mock' }),
      '/api/auth/csrf': () => json({ headerName: 'X-CSRF-TOKEN', token: 't' }),
      [`${TICKET_PATH}/ai/summary`]: () =>
        json({
          summary: 'Reclamação sobre cobrança duplicada, em atendimento.',
          keyPoints: ['Problema relatado: Cobrança duplicada'],
          suggestedNextStep: 'Enviar a primeira resposta ao consumidor.',
          sentiment: 'CALM',
        }),
    };
    const fetchMock = stubServer({
      sessao: {
        authenticated: true,
        account: equipe,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      rotas,
    });
    renderAt(`/reclamacoes/${TICKET_ID}`);

    await userEvent.click(await screen.findByRole('button', { name: 'Gerar resumo' }));
    expect(
      await screen.findByText('Reclamação sobre cobrança duplicada, em atendimento.'),
    ).toBeTruthy();
    expect(screen.getByText('Enviar a primeira resposta ao consumidor.')).toBeTruthy();
    expect(screen.getByText(/revise antes de usar/)).toBeTruthy();
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/ai/summary'))).toBe(true);

    cleanup();
    stubServer({ rotas });
    renderAt(`/reclamacoes/${TICKET_ID}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cobrança duplicada' }),
    ).toBeTruthy();
    expect(screen.queryByText('Resumo assistido por IA')).toBeNull();
  });
});
