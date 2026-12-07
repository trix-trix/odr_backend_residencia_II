// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  NotificationPage,
  NotificationResponse,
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

const notificacao: NotificationResponse = {
  id: '9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76',
  type: 'NEW_MESSAGE',
  ticketId: '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
  content: 'Você recebeu uma nova mensagem.',
  readAt: null,
  createdAt: new Date(2026, 9, 5, 14, 30).toISOString(),
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagina(data: NotificationResponse[], page = 1, totalPages = 1): NotificationPage {
  return { data, pagination: { page, pageSize: 20, total: data.length, totalPages } };
}

/** Renders the whole app at `/notificacoes`; `lista` answers `GET /api/notifications?...`. */
function renderApp(sessao: AuthSessionResponse, lista: (url: URL) => Response) {
  const chamadas: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      chamadas.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url.includes('/api/notifications/unread-count')) return json({ count: 1 });
      if (url.includes('/api/notifications/read-all')) return new Response(null, { status: 204 });
      if (url.includes(`/api/notifications/${notificacao.id}/read`)) {
        return json({ ...notificacao, readAt: new Date().toISOString() });
      }
      if (url.includes('/api/notifications?')) return lista(new URL(url, 'http://localhost'));
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/notificacoes'] }),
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

describe('NotificationsPage', () => {
  it('lists the notifications with their text, the new badge and the date', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([notificacao])));

    expect(await screen.findByRole('heading', { level: 1, name: 'Notificações' })).toBeTruthy();
    expect(await screen.findByText('Você recebeu uma nova mensagem.')).toBeTruthy();
    expect(screen.getByText('Nova mensagem')).toBeTruthy();
    expect(screen.getByText('Não lida')).toBeTruthy();
    expect(screen.getByText('05/10/2026 14:30')).toBeTruthy();
    expect(screen.getByText('1 não lida')).toBeTruthy();
  });

  it('says there are no notifications when the list is empty', async () => {
    renderApp(sessaoAutenticada, () => json(pagina([])));

    expect(await screen.findByText('Você não tem notificações.')).toBeTruthy();
    expect(screen.getByText('As atualizações dos seus atendimentos aparecerão aqui.')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Não lidas' }));
    expect(await screen.findByText('Você não tem notificações não lidas.')).toBeTruthy();
    expect(
      screen.getByText('Selecione Todas para consultar as notificações já lidas.'),
    ).toBeTruthy();
  });

  it('marks the notification as read and opens its ticket when clicked', async () => {
    const { router, chamadas } = renderApp(sessaoAutenticada, () => json(pagina([notificacao])));

    await screen.findByText('Você recebeu uma nova mensagem.');
    await userEvent.click(screen.getByRole('button', { name: 'Abrir atendimento' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/reclamacoes/4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21',
      ),
    );
    expect(
      chamadas.includes('POST /api/notifications/9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76/read'),
    ).toBe(true);
  });

  it('marks every notification as read from the action bar', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, () => json(pagina([notificacao])));

    await screen.findByText('1 não lida');
    await userEvent.click(await screen.findByRole('button', { name: 'Marcar todas como lidas' }));

    await waitFor(() => expect(chamadas.includes('POST /api/notifications/read-all')).toBe(true));
  });

  it('offers an individual read action and no ticket link when ticketId is null', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, () =>
      json(pagina([{ ...notificacao, ticketId: null }])),
    );

    expect(await screen.findByText('Você recebeu uma nova mensagem.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Abrir atendimento' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Marcar como lida' }));

    await waitFor(() =>
      expect(
        chamadas.includes('POST /api/notifications/9f8a4c77-2b6d-4c5e-8da7-8dbf6e4b3c76/read'),
      ).toBe(true),
    );
  });

  it('asks only for unread notifications when the filter is on', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, () => json(pagina([notificacao])));

    const filtro = await screen.findByRole('button', { name: 'Não lidas' });
    await userEvent.click(filtro);

    await waitFor(() => expect(chamadas.some((url) => url.includes('unread=true'))).toBe(true));
    expect(filtro.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows a service error and retries the list when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(sessaoAutenticada, () => {
      chamadasDaLista += 1;
      if (chamadasDaLista === 1) {
        return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      }
      return json(pagina([notificacao]));
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Você recebeu uma nova mensagem.')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('pages through the notifications with the previous and next buttons', async () => {
    const { chamadas } = renderApp(sessaoAutenticada, (url) => {
      const page = Number(url.searchParams.get('page'));
      return json(page === 2 ? pagina([notificacao], 2, 2) : pagina([notificacao], 1, 2));
    });

    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
    const anterior = screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement;
    expect(anterior.disabled).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));

    expect(await screen.findByText('Página 2 de 2')).toBeTruthy();
    expect(chamadas.some((url) => url.includes('page=2'))).toBe(true);
  });

  it('sends a visitor without a session to sign in', async () => {
    const { router, chamadas } = renderApp(visitante, () => json(pagina([notificacao])));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(chamadas.some((url) => url.includes('/api/notifications?'))).toBe(false);
  });
});
