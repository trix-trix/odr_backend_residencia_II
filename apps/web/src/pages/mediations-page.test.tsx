// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  MediationPage,
  MediationResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const chamadoId = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';

const conta: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'SECTOR',
  role: {
    id: '0d6e2f1a-3b4c-4d5e-8f70-1a2b3c4d5e6f',
    code: 'MEDIATOR',
    name: 'Mediadora',
    scope: 'SECTOR',
    permissions: ['MEDIATION_CONDUCT'],
  },
  permissions: ['MEDIATION_CONDUCT'],
};

const semPermissao: AccountResponse = {
  ...conta,
  role: {
    id: '0d6e2f1a-3b4c-4d5e-8f70-1a2b3c4d5e6f',
    code: 'MANAGER',
    name: 'Gerente',
    scope: 'SECTOR',
    permissions: ['TICKET_VIEW_ASSIGNED'],
  },
  permissions: ['TICKET_VIEW_ASSIGNED'],
};

const sessaoAutenticada: AuthSessionResponse = {
  authenticated: true,
  account: conta,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const sessaoSemPermissao: AuthSessionResponse = {
  authenticated: true,
  account: semPermissao,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const mediacao: MediationResponse = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  ticketId: chamadoId,
  mediatorId: null,
  status: 'FORWARDED',
  refusalJustification: null,
  responseDeadlineAt: new Date(2026, 9, 12, 18, 0).toISOString(),
  startedAt: null,
  closedAt: null,
  conversationId: null,
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagina(data: MediationResponse[], page = 1, totalPages = 1): MediationPage {
  return { data, pagination: { page, pageSize: 20, total: data.length, totalPages } };
}

/** Renders the whole app at `/mediacoes`; `lista` answers `GET /api/mediations?...`. */
function renderApp(sessao: AuthSessionResponse, lista: (url: URL) => Response) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      chamadas.push(url);
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url.includes('/api/mediations?')) return lista(new URL(url, 'http://localhost'));
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/mediacoes'] }),
  );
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

describe('MediationsPage', () => {
  it('lists the mediation queue with its situation, deadline and mediator state', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([mediacao])));

    expect(await screen.findByRole('heading', { level: 1, name: 'Mediações' })).toBeTruthy();
    const lista = await within(await screen.findByRole('main')).findByRole('list');
    expect(within(lista).getByText('Aguardando mediador')).toBeTruthy();
    expect(within(lista).getByText('Sem mediador')).toBeTruthy();
    expect(within(lista).getByText(/^Prazo de resposta: 12\/10\/2026 18:00/)).toBeTruthy();
  });

  it('shows a refusal justification as literal text, never as markup', async () => {
    const recusada: MediationResponse = {
      ...mediacao,
      id: 'a1b2c3d4-0000-4000-8000-000000000002',
      mediatorId: '6c5d1f44-9e3a-4f2b-8d81-5a6b7c8d9e0f',
      status: 'REFUSED',
      refusalJustification: '<b>x</b>',
    };
    renderApp(sessaoAutenticada, () => json(pagina([recusada])));

    expect(await screen.findByText('<b>x</b>')).toBeTruthy();
    expect(document.querySelector('b')).toBeNull();
  });

  it('asks the server for the chosen situation and returns to page 1', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, () => json(pagina([mediacao])));

    await within(await screen.findByRole('main')).findByRole('list');
    await userEvent.selectOptions(screen.getByLabelText('Situação'), 'IN_PROGRESS');

    await waitFor(() =>
      expect(chamadas.some((url) => url.includes('status=IN_PROGRESS'))).toBe(true),
    );
    expect(chamadas.some((url) => url.includes('page=1'))).toBe(true);
  });

  it('opens the ticket of a mediation when Abrir caso is pressed', async () => {
    const { router } = renderApp(sessaoAutenticada, () => json(pagina([mediacao])));

    await userEvent.click(await screen.findByRole('button', { name: 'Abrir caso' }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/reclamacoes/${chamadoId}`));
  });

  it('invites nothing and says so when the queue is empty', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([])));

    expect(await screen.findByText('Nenhuma mediação encontrada.')).toBeTruthy();
  });

  it('shows a service error and retries the queue when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(sessaoAutenticada, (url) => {
      if (url.searchParams.get('pageSize') === '1') return json(pagina([]));
      chamadasDaLista += 1;
      if (chamadasDaLista === 1) {
        return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      }
      return json(pagina([mediacao]));
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('button', { name: 'Abrir caso' })).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('pages through the queue with the previous and next buttons', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, (url) => {
      const page = Number(url.searchParams.get('page'));
      return json(page === 2 ? pagina([mediacao], 2, 2) : pagina([mediacao], 1, 2));
    });

    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
    const anterior = screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement;
    expect(anterior.disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(await screen.findByText('Página 2 de 2')).toBeTruthy();
    expect(chamadas.some((url) => url.includes('page=2'))).toBe(true);
  });

  it('sends an account without MEDIATION_CONDUCT away from the queue', async () => {
    const { router, chamadas } = renderApp(sessaoSemPermissao, () => json(pagina([mediacao])));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(chamadas.some((url) => url.includes('/api/mediations?'))).toBe(false);
  });

  it('sends a visitor without a session to sign in', async () => {
    const { router, chamadas } = renderApp(visitante, () => json(pagina([mediacao])));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(chamadas.some((url) => url.includes('/api/mediations?'))).toBe(false);
  });
});
