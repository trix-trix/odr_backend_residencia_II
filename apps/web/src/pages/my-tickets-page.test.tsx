// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  TicketPage,
  TicketSummary,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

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

const sessaoAutenticada: AuthSessionResponse = {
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

const chamado: TicketSummary = {
  id: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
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
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagina(data: TicketSummary[], page = 1, totalPages = 1): TicketPage {
  return { data, pagination: { page, pageSize: 20, total: data.length, totalPages } };
}

/** Renders the whole app at `path`; `lista` answers `GET /api/tickets?...`. */
function renderApp(
  sessao: AuthSessionResponse,
  lista: (url: URL) => Response,
  path = '/reclamacoes',
) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      chamadas.push(url);
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url.includes('/api/tickets?')) return lista(new URL(url, 'http://localhost'));
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, chamadas };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('MyTicketsPage', () => {
  it('lists the signed-in consumer tickets with their problem and tracking code', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([chamado])));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Minhas reclamações' }),
    ).toBeTruthy();
    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByText('Código K7QM-4TXP-92HD')).toBeTruthy();
  });

  it('invites the consumer to register a complaint when the list is empty', async () => {
    const { router } = renderApp(sessaoAutenticada, () => json(pagina([])));

    expect(await screen.findByText('Você ainda não registrou nenhuma reclamação.')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Registrar uma reclamação' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes/nova'));
  });

  it('opens the ticket detail when a ticket is clicked', async () => {
    const { router } = renderApp(sessaoAutenticada, () => json(pagina([chamado])));

    await userEvent.click(await screen.findByRole('button', { name: /Cobrança duplicada/ }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/reclamacoes/4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
      ),
    );
  });

  it('shows a service error and retries the list when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(sessaoAutenticada, () => {
      chamadasDaLista += 1;
      if (chamadasDaLista === 1) {
        return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      }
      return json(pagina([chamado]));
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('pages through the list with the previous and next buttons', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, (url) => {
      const page = Number(url.searchParams.get('page'));
      return json(page === 2 ? pagina([chamado], 2, 2) : pagina([chamado], 1, 2));
    });

    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
    const anterior = screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement;
    expect(anterior.disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(await screen.findByText('Página 2 de 2')).toBeTruthy();
    expect(chamadas.some((url) => url.includes('page=2'))).toBe(true);
    const proxima = screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement;
    expect(proxima.disabled).toBe(true);
  });

  it('sends a visitor without a session to sign in', async () => {
    const { router, chamadas } = renderApp(visitante, () => json(pagina([chamado])));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(chamadas.some((url) => url.includes('/api/tickets?'))).toBe(false);
  });

  it('shows not-found and transient lookup error alerts from key sign-in and tolerates malformed query values', async () => {
    renderApp(
      sessaoAutenticada,
      () => json(pagina([chamado])),
      '/reclamacoes?codigoNaoEncontrado=%22NOPE%22',
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'o código NOPE não foi encontrado entre seus casos',
    );
    cleanup();

    renderApp(
      sessaoAutenticada,
      () => json(pagina([chamado])),
      '/reclamacoes?erroConsultaCodigo=%22K7QM-4TXP-92HD%22',
    );
    expect((await screen.findByRole('alert')).textContent).toContain(
      'não foi possível consultar o código K7QM-4TXP-92HD agora',
    );
    cleanup();

    renderApp(
      sessaoAutenticada,
      () => json(pagina([chamado])),
      '/reclamacoes?codigoNaoEncontrado=1234',
    );
    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('hides the lookup form and + Nova reclamação when an anonymous consumer already has a ticket, and offers account upgrade', async () => {
    const sessaoAnonima: AuthSessionResponse = {
      authenticated: true,
      account: { ...conta, name: null, email: null, anonymous: true },
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    };
    renderApp(sessaoAnonima, () => json(pagina([chamado])));

    expect(await screen.findByRole('heading', { level: 1, name: 'Minha reclamação' })).toBeTruthy();
    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.queryByLabelText('Código de acompanhamento')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Nova reclamação' })).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: 'Identificar minha conta' })).toBeTruthy();
  });

  it('does not show the account upgrade form to identified consumers', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([chamado])));

    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2, name: 'Identificar minha conta' })).toBeNull();
  });
});
