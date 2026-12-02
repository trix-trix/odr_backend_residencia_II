// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuditLogEntry,
  AuditLogPage,
  AuthSessionResponse,
  Permission,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const GESTORA_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const CARGO_ID = '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43';
const PAULO_ID = '8d7e3f66-1a5c-4b4d-8fc6-7cae5d3a2b65';

function conta(permissions: Permission[]): AccountResponse {
  return {
    id: GESTORA_ID,
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'INSTALLATION',
    role: { id: CARGO_ID, code: null, name: 'Gestora', scope: 'INSTALLATION', permissions },
    permissions,
  };
}

const cadastro: AuditLogEntry = {
  id: '9e8f4a77-2b6d-4c5e-9d0a-8dbd6e4b3c76',
  employeeId: GESTORA_ID,
  employeeName: 'Marina Lopes',
  action: 'EMPLOYEE_CREATED',
  targetType: 'EMPLOYEE',
  targetId: PAULO_ID,
  metadata: { name: 'Paulo Nunes', enabled: true },
  createdAt: new Date(2026, 8, 1, 9, 30).toISOString(),
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagina(data: AuditLogEntry[], page = 1, totalPages = 1): AuditLogPage {
  return { data, pagination: { page, pageSize: 20, total: data.length, totalPages } };
}

/** Renders the app at `/administracao/auditoria`; `lista` answers `GET /api/admin/audit`. */
function renderApp(permissions: Permission[], lista: (url: URL) => Response) {
  const sessao: AuthSessionResponse = {
    authenticated: true,
    account: conta(permissions),
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
  };
  const chamadas: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url.includes('/api/admin/audit')) {
        const parsed = new URL(url, 'http://localhost');
        chamadas.push(parsed);
        return lista(parsed);
      }
      if (url.includes('/api/admin/employees')) {
        return json({
          data: [
            {
              id: PAULO_ID,
              name: 'Paulo Nunes',
              email: null,
              roleId: CARGO_ID,
              roleName: 'Atendente',
              sectorId: null,
              sectorName: null,
              enabled: true,
              createdAt: new Date(2026, 8, 1).toISOString(),
              version: 0,
            },
          ],
          pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
        });
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/auditoria'] }),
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

describe('AuditAdminPage', () => {
  it('lists each entry with its action, author, time and target', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([cadastro])));

    expect(await screen.findByRole('heading', { level: 1, name: 'Auditoria' })).toBeTruthy();
    // The action name is also a filter option, so the entry is found through its author.
    const entrada = (await screen.findByText('Por Marina Lopes')).closest('ul')?.closest('li');
    expect(entrada?.querySelector('p')?.textContent).toBe('Funcionário cadastrado');
    expect(screen.getByText('01/09/2026 09:30')).toBeTruthy();
    expect(screen.getByText('Funcionário: Paulo Nunes (ativo)')).toBeTruthy();
  });

  it('says so when there is nothing to show', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([])));

    expect(await screen.findByText('Nenhum registro encontrado.')).toBeTruthy();
  });

  it('sends the chosen action and author as filters and returns to the first page', async () => {
    const user = userEvent.setup();
    const { chamadas } = renderApp(['INSTALLATION_CONFIGURE'], (url) =>
      json(pagina([cadastro], Number(url.searchParams.get('page') ?? '1'), 3)),
    );

    await screen.findByText('Por Marina Lopes');
    await user.click(screen.getByRole('button', { name: 'Próxima' }));
    await waitFor(() => expect(chamadas.at(-1)?.searchParams.get('page')).toBe('2'));

    await user.selectOptions(screen.getByLabelText('Ação'), 'ROLE_UPDATED');
    await waitFor(() => expect(chamadas.at(-1)?.searchParams.get('action')).toBe('ROLE_UPDATED'));
    expect(chamadas.at(-1)?.searchParams.get('page')).toBe('1');

    await screen.findByRole('option', { name: 'Paulo Nunes' });
    await user.selectOptions(screen.getByLabelText('Responsável'), PAULO_ID);
    await waitFor(() => expect(chamadas.at(-1)?.searchParams.get('employeeId')).toBe(PAULO_ID));
  });

  it('shows an error with a retry when the list fails', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json({ message: 'falhou', fieldErrors: {} }, 500));

    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
  });

  it('sends an account without INSTALLATION_CONFIGURE away', async () => {
    const { router } = renderApp(['SECTOR_MANAGE'], () => json(pagina([])));

    await waitFor(() =>
      expect(router.state.location.pathname).not.toBe('/administracao/auditoria'),
    );
  });
});
