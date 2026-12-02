// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  Permission,
  TicketPage,
  TicketSummary,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const EQUIPE_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';

function contaDeEquipe(permissions: Permission[]): AccountResponse {
  return {
    id: EQUIPE_ID,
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
      permissions,
    },
    permissions,
  };
}

const atendente = contaDeEquipe(['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND']);
const gerente = contaDeEquipe(['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL', 'TICKET_RESPOND']);
const semPermissao = contaDeEquipe([]);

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
  assigneeId: EQUIPE_ID,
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

/** Renders the whole app at `/atendimentos`; `lista` answers `GET /api/tickets?...`. */
function renderApp(sessao: AuthSessionResponse, lista: (url: URL) => Response) {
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
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/atendimentos'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, chamadas };
}

/** The query string of the most recent `GET /api/tickets` call. */
function ultimaConsulta(chamadas: string[]): URLSearchParams {
  const listagens = chamadas.filter((url) => url.includes('/api/tickets?'));
  return new URL(listagens.at(-1) ?? '', 'http://localhost').searchParams;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('StaffTicketsPage', () => {
  it('shows the queue heading and the tickets assigned to the signed-in staff', async () => {
    renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Atendimentos' })).toBeTruthy();
    const filterCard = screen.getByRole('region', { name: 'Filtros de atendimentos' });
    expect(filterCard.className).toContain('bg-card');
    expect(filterCard.className).toContain('rounded-xl');
    expect(screen.getByLabelText('Buscar por assunto')).toBeTruthy();
    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByText('K7QM-4TXP-92HD')).toBeTruthy();
  });

  it('lists "Meus atendimentos" by filtering on the signed-in staff member', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );

    await screen.findByText('Cobrança duplicada');

    expect(ultimaConsulta(chamadas).get('assigneeId')).toBe(EQUIPE_ID);
  });

  it('offers no "Todos" scope to a staff member without TICKET_VIEW_ALL', async () => {
    renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );

    await screen.findByText('Cobrança duplicada');

    expect(screen.queryByRole('button', { name: 'Todos' })).toBeNull();
  });

  it('drops the assignee filter when "Todos" is chosen by someone who can see all', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: gerente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      (url) => json(pagina(url.searchParams.has('assigneeId') ? [] : [chamado])),
    );
    await screen.findByText('Cobrança duplicada');

    expect(ultimaConsulta(chamadas).has('assigneeId')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Meus atendimentos' }));
    await waitFor(() => expect(ultimaConsulta(chamadas).get('assigneeId')).toBe(EQUIPE_ID));
    await screen.findByText('Você não tem atendimentos.');
    await userEvent.click(screen.getByRole('button', { name: 'Todos' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Todos' }).getAttribute('aria-pressed')).toBe(
        'true',
      ),
    );
    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
  });

  it('sends the chosen situation as the status filter', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );
    await screen.findByText('Cobrança duplicada');

    await userEvent.selectOptions(screen.getByLabelText('Situação'), 'IN_MEDIATION');

    await waitFor(() => expect(ultimaConsulta(chamadas).get('status')).toBe('IN_MEDIATION'));
  });

  it('sends inclusive date bounds and the selected sorting without changing the assigned scope', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );
    await screen.findByText('Cobrança duplicada');
    await userEvent.click(screen.getByText('Mais filtros'));
    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2026-10-05' } });
    await userEvent.selectOptions(screen.getByLabelText('Ordenar por'), 'createdAt');

    await waitFor(() => {
      const query = ultimaConsulta(chamadas);
      expect(query.get('from')).toBe(new Date(2026, 9, 1).toISOString());
      expect(query.get('to')).toBe(new Date(2026, 9, 5, 23, 59, 59, 999).toISOString());
      expect(query.get('sort')).toBe('createdAt');
      expect(query.get('assigneeId')).toBe(EQUIPE_ID);
    });
  });

  it('sends the search text as q when the search is submitted', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );
    await screen.findByText('Cobrança duplicada');

    await userEvent.type(screen.getByLabelText('Buscar por assunto'), 'cobrança');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(chamadas.some((url) => url.includes('q=cobran%C3%A7a'))).toBe(true));
    expect(ultimaConsulta(chamadas).get('q')).toBe('cobrança');
  });

  it('clears every filter with "Limpar filtros"', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );
    await screen.findByText('Cobrança duplicada');
    await userEvent.selectOptions(screen.getByLabelText('Situação'), 'IN_MEDIATION');
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'DENUNCIA');
    await userEvent.type(screen.getByLabelText('Buscar por assunto'), 'cobrança');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(ultimaConsulta(chamadas).get('q')).toBe('cobrança'));

    await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await waitFor(() => {
      const consulta = ultimaConsulta(chamadas);
      expect(consulta.has('status')).toBe(false);
      expect(consulta.has('type')).toBe(false);
      expect(consulta.has('q')).toBe(false);
    });
    expect((screen.getByLabelText('Situação') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Buscar por assunto') as HTMLInputElement).value).toBe('');
  });

  it('opens ticket details from the row action', async () => {
    const { router } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );

    await userEvent.click(
      await screen.findByRole('button', { name: 'Ver atendimento: Cobrança duplicada' }),
    );

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/reclamacoes/4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
      ),
    );
  });

  it('says the staff member has no attendances when "Meus atendimentos" is empty', async () => {
    renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([])),
    );

    expect(await screen.findByText('Você não tem atendimentos.')).toBeTruthy();
  });

  it('shows a service error and retries the queue when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => {
        chamadasDaLista += 1;
        if (chamadasDaLista === 1) {
          return json({ message: 'indisponivel', fieldErrors: {} }, 503);
        }
        return json(pagina([chamado]));
      },
    );

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Cobrança duplicada')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('sends a signed-in account without any queue permission back to the home page', async () => {
    const { router, chamadas } = renderApp(
      {
        authenticated: true,
        account: semPermissao,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      () => json(pagina([chamado])),
    );

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(chamadas.some((url) => url.includes('/api/tickets?'))).toBe(false);
  });

  it('pages through the queue with the previous and next buttons', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      (url) => {
        const page = Number(url.searchParams.get('page'));
        return json(page === 2 ? pagina([chamado], 2, 2) : pagina([chamado], 1, 2));
      },
    );

    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(await screen.findByText('Página 2 de 2')).toBeTruthy();
    expect(chamadas.some((url) => url.includes('page=2'))).toBe(true);
    expect((screen.getByRole('button', { name: 'Próxima' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('goes back to the first page when a filter changes', async () => {
    const { chamadas } = renderApp(
      {
        authenticated: true,
        account: atendente,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      (url) => {
        const page = Number(url.searchParams.get('page'));
        return json(page === 2 ? pagina([chamado], 2, 2) : pagina([chamado], 1, 2));
      },
    );
    await screen.findByText('Página 1 de 2');
    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    await screen.findByText('Página 2 de 2');

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'DENUNCIA');

    await waitFor(() => expect(ultimaConsulta(chamadas).get('page')).toBe('1'));
    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
  });
});
