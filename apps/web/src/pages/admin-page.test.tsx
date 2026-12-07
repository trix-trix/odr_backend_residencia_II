// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse, Permission } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

/** A staff account; the menu and the admin home follow its permissions, not its role. */
function equipe(permissions: Permission[]): AuthSessionResponse {
  const account: AccountResponse = {
    id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'INSTALLATION',
    role: {
      id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
      code: null,
      name: 'Gestora',
      scope: 'INSTALLATION',
      permissions,
    },
    permissions,
  };
  return {
    authenticated: true,
    account,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
  };
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Renders the whole app at `/administracao`; every URL but the session answers 404. */
function renderApp(sessao: AuthSessionResponse) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/session')) return json(sessao);
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('AdminPage', () => {
  it('shows a card with a link for each section the account may manage', async () => {
    renderApp(equipe(['INSTALLATION_CONFIGURE', 'SECTOR_MANAGE']));

    expect(await screen.findByRole('heading', { level: 1, name: 'Administração' })).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(
      within(main.getByRole('region', { name: 'Operação e acesso' })).getAllByRole('link'),
    ).toHaveLength(7);
    expect(
      within(main.getByRole('region', { name: 'Personalização' })).getAllByRole('link'),
    ).toHaveLength(1);
    expect(main.getByRole('link', { name: 'Abrir Categorias' }).getAttribute('href')).toBe(
      '/administracao/categorias',
    );
    expect(main.getByRole('link', { name: 'Abrir Setores' }).getAttribute('href')).toBe(
      '/administracao/setores',
    );
    expect(main.getByRole('link', { name: 'Abrir Funcionários' }).getAttribute('href')).toBe(
      '/administracao/funcionarios',
    );
    expect(main.getByRole('link', { name: 'Abrir Cargos e permissões' }).getAttribute('href')).toBe(
      '/administracao/cargos',
    );
    expect(main.getByRole('link', { name: 'Abrir Identidade visual' }).getAttribute('href')).toBe(
      '/administracao/identidade',
    );
    expect(main.getByRole('link', { name: 'Abrir Auditoria' }).getAttribute('href')).toBe(
      '/administracao/auditoria',
    );
    expect(
      main.getByRole('link', { name: 'Abrir Inteligência artificial' }).getAttribute('href'),
    ).toBe('/administracao/inteligencia-artificial');
  });

  it('shows only the sections whose permission the account holds', async () => {
    renderApp(equipe(['SECTOR_MANAGE']));

    await screen.findByRole('heading', { level: 1, name: 'Administração' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('heading', { level: 2, name: 'Setores' })).toBeTruthy();
    expect(main.getAllByRole('link')).toHaveLength(1);
    expect(main.queryByRole('link', { name: 'Abrir Categorias' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Abrir Funcionários' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Abrir Cargos e permissões' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Abrir Identidade visual' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Abrir Auditoria' })).toBeNull();
  });

  it('shows only the screens that call /api/admin/ to INSTALLATION_CONFIGURE', async () => {
    renderApp(equipe(['INSTALLATION_CONFIGURE']));

    await screen.findByRole('heading', { level: 1, name: 'Administração' });
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('link')).toHaveLength(7);
    expect(main.queryByRole('link', { name: 'Abrir Setores' })).toBeNull();
  });

  it('does not offer the admin screens to a manager with only the finer permissions', async () => {
    renderApp(equipe(['SECTOR_MANAGE', 'CATEGORY_MANAGE', 'STAFF_VIEW', 'STAFF_PERMISSIONS']));

    await screen.findByRole('heading', { level: 1, name: 'Administração' });
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('link')).toHaveLength(1);
    expect(main.getByRole('link', { name: 'Abrir Setores' })).toBeTruthy();
  });

  it('sends a staff account with no administration permission to the home page', async () => {
    const { router } = renderApp(equipe(['TICKET_VIEW_ALL']));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('sends a visitor to sign in', async () => {
    const { router } = renderApp(visitante);

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
  });
});
