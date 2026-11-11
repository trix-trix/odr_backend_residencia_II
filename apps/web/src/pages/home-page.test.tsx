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

const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

/** A staff account; the home page follows its permissions, not its role. */
function equipe(permissions: AccountResponse['permissions']): AuthSessionResponse {
  return {
    authenticated: true,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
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

  it('says so, and retries, when the session cannot be loaded', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const main = within(await screen.findByRole('main'));
    expect(await main.findByRole('alert')).toBeTruthy();
    expect(main.queryByRole('status')).toBeNull();
    const before = fetchMock.mock.calls.length;
    await userEvent.click(main.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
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
    renderHome({
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeTruthy();
    expect(screen.queryByText('Esta área estará disponível em breve.')).toBeNull();
  });

  it('offers the complaint list and the new complaint form to a signed-in consumer', async () => {
    renderHome({
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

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
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
      account: { ...conta, name: null, email: null, anonymous: true },
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Acesso anônimo' })).toBeTruthy();
  });

  it('does not link to the prototype', async () => {
    renderHome(visitante);

    await screen.findByRole('heading', { level: 1, name: 'Resolva seu conflito com segurança' });
    expect(screen.queryByRole('link', { name: 'Ver protótipo (demonstração)' })).toBeNull();
  });

  it('offers the staff queue to an employee who views all tickets, and no complaint links', async () => {
    renderHome(equipe(['TICKET_VIEW_ALL']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Abrir atendimentos' }).getAttribute('href')).toBe(
      '/atendimentos',
    );
    expect(main.queryByRole('link', { name: 'Ver minhas reclamações' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Registrar nova reclamação' })).toBeNull();
  });

  it('offers the mediations to an employee who conducts them', async () => {
    renderHome(equipe(['MEDIATION_CONDUCT']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Abrir mediações' }).getAttribute('href')).toBe(
      '/mediacoes',
    );
    expect(main.queryByRole('link', { name: 'Abrir atendimentos' })).toBeNull();
  });

  it('shows only the title to an employee without staff permissions', async () => {
    renderHome(equipe([]));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina' });
    const main = within(screen.getByRole('main'));
    expect(main.queryByRole('link')).toBeNull();
    expect(main.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('offers the administration card to an employee with an administration permission', async () => {
    renderHome(equipe(['INSTALLATION_CONFIGURE']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina' });
    const main = within(screen.getByRole('main'));
    expect(main.getByText('Gerencie categorias, setores, equipe e cargos.')).toBeTruthy();
    expect(main.getByRole('link', { name: 'Abrir administração' }).getAttribute('href')).toBe(
      '/administracao',
    );
  });

  it('does not offer the administration card to a consumer', async () => {
    renderHome({
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' });
    expect(screen.queryByRole('link', { name: 'Abrir administração' })).toBeNull();
  });
});
