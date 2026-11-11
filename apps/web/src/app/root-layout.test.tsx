// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

import { createAppRouter } from '@/router';
import { resetCsrfToken } from '@/lib/api/client';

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

const visitante: AuthSessionResponse = { authenticated: false, account: null };
const autenticada: AuthSessionResponse = { authenticated: true, account: { ...conta } };

/** A staff account; the menu follows its permissions, not its role. */
function equipe(permissions: AccountResponse['permissions']): AuthSessionResponse {
  return {
    authenticated: true,
    account: {
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      anonymous: false,
      scope: 'SECTOR',
      role: {
        id: '0d6f3a2e-4b1c-4e8a-8f2d-9c7e1a5b3f60',
        code: 'MEDIATOR',
        name: 'Mediadora',
        scope: 'SECTOR',
        permissions,
      },
      permissions,
    },
  };
}
const anonima: AuthSessionResponse = {
  authenticated: true,
  account: { ...conta, name: null, email: null, anonymous: true },
};

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stands in for the API, answering by URL. */
function stubServer(session: AuthSessionResponse) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input.toString();
    const method = init?.method ?? 'GET';
    if (url === '/api/auth/session') return json(session);
    if (url === '/api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
    if (url === '/api/notifications/unread-count') return json({ count: 2 });
    if (url === '/api/auth/logout' && method === 'POST') {
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderApp() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('RootLayout', () => {
  it('offers sign-in links to a visitor and no sign-out button', async () => {
    stubServer(visitante);
    renderApp();

    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    expect(await within(nav).findByRole('link', { name: 'Entrar' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Criar conta' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Continuar sem login' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull();
  });

  it('greets a signed-in consumer by first name and hides the sign-in link', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    expect(await within(nav).findByText('Olá, Ana')).toBeTruthy();
    expect(within(nav).getByRole('button', { name: 'Sair' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Entrar' })).toBeNull();
  });

  it('offers the complaint links to a signed-in account inside the main menu', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect(
      (await nav.findByRole('link', { name: 'Minhas reclamações' })).getAttribute('href'),
    ).toBe('/reclamacoes');
    expect(nav.getByRole('link', { name: 'Nova reclamação' }).getAttribute('href')).toBe(
      '/reclamacoes/nova',
    );
  });

  it('does not offer the complaint links to a visitor', async () => {
    stubServer(visitante);
    renderApp();

    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    await within(nav).findByRole('link', { name: 'Entrar' });
    expect(within(nav).queryByRole('link', { name: 'Minhas reclamações' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Nova reclamação' })).toBeNull();
  });

  it('offers the notifications link with the unread count to a signed-in account', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    const link = await nav.findByRole('link', { name: 'Notificações, 2 não lidas' });
    expect(link.getAttribute('href')).toBe('/notificacoes');
  });

  it('does not offer notifications, or call the unread count, to a visitor', async () => {
    const fetchMock = stubServer(visitante);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Entrar' });
    expect(nav.queryByRole('link', { name: /^Notificações/ })).toBeNull();
    expect(
      fetchMock.mock.calls.some(([url]) => url.toString() === '/api/notifications/unread-count'),
    ).toBe(false);
  });

  it('shows the anonymous label for an anonymous account', async () => {
    stubServer(anonima);
    renderApp();

    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    expect(await within(nav).findByText('Acesso anônimo')).toBeTruthy();
  });

  it('offers a skip link to the main content', async () => {
    stubServer(visitante);
    renderApp();

    const skip = await screen.findByRole('link', { name: 'Ir para o conteúdo' });
    expect(skip.getAttribute('href')).toBe('#conteudo');
    expect(document.querySelector('a[href], button')).toBe(skip);
    expect(screen.getByRole('main').id).toBe('conteudo');
  });

  it('posts to the logout endpoint when the sign-out button is clicked', async () => {
    const fetchMock = stubServer(autenticada);
    renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'Sair' }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => url === '/api/auth/logout' && init?.method === 'POST',
        ),
      ).toBe(true),
    );
  });

  it('offers the staff queue, and not the consumer links, to an employee who views assigned tickets', async () => {
    stubServer(equipe(['TICKET_VIEW_ASSIGNED']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Atendimentos' })).getAttribute('href')).toBe(
      '/atendimentos',
    );
    expect(nav.queryByRole('link', { name: 'Minhas reclamações' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Nova reclamação' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Mediações' })).toBeNull();
  });

  it('offers the mediations link to an employee who conducts mediations', async () => {
    stubServer(equipe(['MEDIATION_CONDUCT']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Mediações' })).getAttribute('href')).toBe(
      '/mediacoes',
    );
    expect(nav.queryByRole('link', { name: 'Atendimentos' })).toBeNull();
  });

  it('does not offer the staff links to a consumer', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Minhas reclamações' });
    expect(nav.queryByRole('link', { name: 'Atendimentos' })).toBeNull();
    expect(nav.queryByRole('link', { name: 'Mediações' })).toBeNull();
  });

  it('offers the administration link to an employee who manages a section', async () => {
    stubServer(equipe(['CATEGORY_MANAGE']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    expect((await nav.findByRole('link', { name: 'Administração' })).getAttribute('href')).toBe(
      '/administracao',
    );
  });

  it('does not offer the administration link to a consumer', async () => {
    stubServer(autenticada);
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Minhas reclamações' });
    expect(nav.queryByRole('link', { name: 'Administração' })).toBeNull();
  });

  it('does not offer the administration link to an employee without admin permissions', async () => {
    stubServer(equipe(['MEDIATION_CONDUCT']));
    renderApp();

    const nav = within(await screen.findByRole('navigation', { name: 'Principal' }));
    await nav.findByRole('link', { name: 'Mediações' });
    expect(nav.queryByRole('link', { name: 'Administração' })).toBeNull();
  });
});
