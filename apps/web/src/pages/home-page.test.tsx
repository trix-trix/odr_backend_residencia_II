// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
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

const visitante: AuthSessionResponse = { authenticated: false, account: null };

function renderHome(sessao: AuthSessionResponse) {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify(sessao), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  );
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

describe('HomePage', () => {
  it('shows a skeleton, not the content, while the session is loading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const main = await screen.findByRole('main');
    expect(main.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('invites a visitor to register a complaint, track it, or sign in', async () => {
    renderHome(visitante);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Resolva seu conflito com segurança' }),
    ).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Continuar sem login' }).getAttribute('href')).toBe(
      '/anonimo',
    );
    expect(main.getByRole('link', { name: 'Informar chave de acesso' }).getAttribute('href')).toBe(
      '/chave',
    );
    expect(main.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/entrar');
    expect(main.getByRole('link', { name: 'Criar conta' }).getAttribute('href')).toBe('/cadastro');
  });

  it('greets a signed-in consumer by first name', async () => {
    renderHome({ authenticated: true, account: conta });

    expect(await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeTruthy();
    expect(screen.queryByText('Esta área estará disponível em breve.')).toBeNull();
  });

  it('offers the complaint list and the new complaint form to a signed-in consumer', async () => {
    renderHome({ authenticated: true, account: conta });

    await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Ver minhas reclamações' }).getAttribute('href')).toBe(
      '/reclamacoes',
    );
    expect(main.getByRole('link', { name: 'Registrar nova reclamação' }).getAttribute('href')).toBe(
      '/reclamacoes/nova',
    );
  });

  it('labels an anonymous account as anonymous access', async () => {
    renderHome({
      authenticated: true,
      account: { ...conta, name: null, email: null, anonymous: true },
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Acesso anônimo' })).toBeTruthy();
  });

  it('links to the prototype while running in development', async () => {
    renderHome(visitante);

    await screen.findByRole('heading', { level: 1, name: 'Resolva seu conflito com segurança' });
    const link = within(screen.getByRole('main')).getByRole('link', {
      name: 'Ver protótipo (demonstração)',
    });
    expect(link.getAttribute('href')).toBe('/demo');
  });
});
