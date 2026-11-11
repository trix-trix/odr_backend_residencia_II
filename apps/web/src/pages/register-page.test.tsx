// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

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

const signedOut: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers by method and URL; anything not listed is a 404. */
function stubServer(extra: Record<string, () => Response> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`;
    const route = extra[key];
    if (route) return route();
    if (key === 'GET /api/auth/session') return json(signedOut);
    if (key === 'GET /api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
    return json({ message: 'Não encontrado' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(url: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [url] }));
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

describe('RegisterPage', () => {
  it('shows the heading and the link back to sign-in', async () => {
    stubServer();
    renderAt('/cadastro');

    expect(await screen.findByRole('heading', { level: 1, name: 'Criar conta' })).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/entrar');
  });

  it('creates the account, then goes to sign-in with the registered notice', async () => {
    const fetchMock = stubServer({
      'POST /api/auth/register': () => json(conta, 201),
    });
    const router = renderAt('/cadastro');

    await userEvent.type(await screen.findByLabelText('Nome'), 'Ana Souza');
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    const register = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === '/api/auth/register' && init?.method === 'POST',
    );
    expect(register).toBeDefined();
    expect(JSON.parse(String(register?.[1]?.body))).toEqual({
      name: 'Ana Souza',
      email: 'ana@exemplo.com',
      password: 'senha-forte-2026',
    });

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(router.state.location.search).toMatchObject({ registered: true });
    expect(await screen.findByText('Conta criada. Entre para continuar.')).toBeTruthy();
  });
});
