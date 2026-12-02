// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  EmployeePage,
  EmployeeResponse,
  Permission,
  UpdateEmployeeRequest,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

// The dialog has its own tests; here it only reports what it was asked to show.
vi.mock('@/features/admin/components/employee-form-dialog', () => ({
  EmployeeFormDialog: (props: { open: boolean; employee: { name: string } | null }) =>
    props.open ? (
      <div role="dialog" aria-label={props.employee ? 'Editar funcionário' : 'Novo funcionário'} />
    ) : null,
}));

const GESTORA_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const ATENDENTE_ID = '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43';
const SETOR_ID = '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54';
const PAULO_ID = '8d7e3f66-1a5c-4b4d-8fc6-7cae5d3a2b65';

function conta(permissions: Permission[]): AccountResponse {
  return {
    id: GESTORA_ID,
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'INSTALLATION',
    role: {
      id: ATENDENTE_ID,
      code: null,
      name: 'Gestora',
      scope: 'INSTALLATION',
      permissions,
    },
    permissions,
  };
}

const paulo: EmployeeResponse = {
  id: PAULO_ID,
  name: 'Paulo Nunes',
  email: 'paulo@exemplo.com',
  roleId: ATENDENTE_ID,
  roleName: 'Atendente',
  sectorId: SETOR_ID,
  sectorName: 'Atendimento ao cliente',
  enabled: true,
  createdAt: new Date(2026, 8, 1, 9, 0).toISOString(),
  version: 0,
};

const semSetor: EmployeeResponse = {
  ...paulo,
  id: '9e8f4a77-2b6d-4c5e-9d0a-8dbd6e4b3c76',
  name: 'Clara Dias',
  email: null,
  sectorId: null,
  sectorName: null,
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function pagina(data: EmployeeResponse[], page = 1, totalPages = 1): EmployeePage {
  return { data, pagination: { page, pageSize: 20, total: data.length, totalPages } };
}

/**
 * Renders the whole app at `/administracao/funcionarios`. `lista` answers `GET /api/admin/employees?...`
 * and `atualizar` answers `PATCH /api/admin/employees/<id>`.
 */
function renderApp(
  permissions: Permission[],
  lista: (url: URL) => Response,
  atualizar: (id: string, body: UpdateEmployeeRequest) => Response = () => json(paulo),
) {
  const sessao: AuthSessionResponse = {
    authenticated: true,
    account: conta(permissions),
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
  };
  const chamadas: string[] = [];
  const atualizacoes: Array<{ id: string; body: UpdateEmployeeRequest }> = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const metodo = init?.method ?? 'GET';
      if (url.includes('/api/auth/session')) return json(sessao);
      if (url === '/api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url.includes('/api/admin/employees?')) {
        chamadas.push(url);
        return lista(new URL(url, 'http://localhost'));
      }
      if (metodo === 'PATCH' && url.includes('/api/admin/employees/')) {
        const id = url.slice(url.lastIndexOf('/') + 1);
        const body = JSON.parse(String(init?.body)) as UpdateEmployeeRequest;
        atualizacoes.push({ id, body });
        return atualizar(id, body);
      }
      if (url.includes('/api/admin/roles')) {
        return json([
          {
            id: ATENDENTE_ID,
            code: null,
            name: 'Atendente',
            scope: 'SECTOR',
            permissions: ['TICKET_RESPOND'],
            description: null,
            systemRole: false,
            version: 0,
          },
        ]);
      }
      if (url.includes('/api/company/sectors')) {
        return json([
          {
            id: SETOR_ID,
            name: 'Atendimento ao cliente',
            description: null,
            enabled: true,
            version: 0,
          },
        ]);
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/funcionarios'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, chamadas, atualizacoes };
}

/** The query string of the most recent `GET /api/admin/employees` call. */
function ultimaConsulta(chamadas: string[]): URLSearchParams {
  const listagens = chamadas.filter((url) => url.includes('/api/admin/employees?'));
  return new URL(listagens.at(-1) ?? '', 'http://localhost').searchParams;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('EmployeesAdminPage', () => {
  it('lists each employee with role, sector and start date, and never the CPF', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([paulo])));

    expect(await screen.findByRole('heading', { level: 1, name: 'Funcionários' })).toBeTruthy();
    expect(await screen.findByText('Paulo Nunes')).toBeTruthy();
    expect(screen.getByText('paulo@exemplo.com')).toBeTruthy();
    expect(screen.getByText('Cargo: Atendente')).toBeTruthy();
    expect(screen.getByText('Setor: Atendimento ao cliente')).toBeTruthy();
    expect(screen.getByText('Desde 01/09/2026')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\d{3}\.\d{3}|\d{11}/);
  });

  it('says "Sem setor" when the employee has no sector', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([semSetor])));

    expect(await screen.findByText('Sem setor')).toBeTruthy();
  });

  it('offers no create, edit or deactivate action to someone who can only view', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([paulo])));

    await screen.findByText('Paulo Nunes');

    expect(screen.queryByRole('button', { name: 'Novo funcionário' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desativar' })).toBeNull();
  });

  it('deactivates an employee with a PATCH and then shows the deactivated state', async () => {
    let ativo = true;
    const { atualizacoes } = renderApp(
      ['INSTALLATION_CONFIGURE', 'STAFF_MANAGE'],
      () => json(pagina([{ ...paulo, enabled: ativo }])),
      (id, body) => {
        ativo = body.enabled ?? ativo;
        return json({ ...paulo, id, enabled: ativo });
      },
    );
    await screen.findByText('Paulo Nunes');

    await userEvent.click(screen.getByRole('button', { name: 'Desativar' }));

    expect(await screen.findByText('Desativado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ativar' })).toBeTruthy();
    expect(atualizacoes).toEqual([{ id: PAULO_ID, body: { enabled: false, version: 0 } }]);
  });

  it('opens the dialog empty for a new employee and with the employee to edit it', async () => {
    renderApp(['INSTALLATION_CONFIGURE', 'STAFF_MANAGE'], () => json(pagina([paulo])));
    await screen.findByText('Paulo Nunes');

    await userEvent.click(screen.getByRole('button', { name: 'Novo funcionário' }));
    expect(await screen.findByRole('dialog', { name: 'Novo funcionário' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
    expect(await screen.findByRole('dialog', { name: 'Editar funcionário' })).toBeTruthy();
  });

  it('filters by role, situation and search text, and clears them all', async () => {
    const { chamadas } = renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([paulo])));
    await screen.findByText('Paulo Nunes');

    await userEvent.selectOptions(screen.getByLabelText('Cargo'), ATENDENTE_ID);
    await waitFor(() => expect(ultimaConsulta(chamadas).get('roleId')).toBe(ATENDENTE_ID));

    await userEvent.selectOptions(screen.getByLabelText('Situação'), 'Ativos');
    await waitFor(() => expect(ultimaConsulta(chamadas).get('enabled')).toBe('true'));

    await userEvent.type(screen.getByLabelText('Buscar'), 'paulo');
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(ultimaConsulta(chamadas).get('q')).toBe('paulo'));

    await userEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));

    await waitFor(() => {
      const consulta = ultimaConsulta(chamadas);
      expect(consulta.has('roleId')).toBe(false);
      expect(consulta.has('enabled')).toBe(false);
      expect(consulta.has('q')).toBe(false);
    });
    expect((screen.getByLabelText('Cargo') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Situação') as HTMLSelectElement).value).toBe('');
    expect((screen.getByLabelText('Buscar') as HTMLInputElement).value).toBe('');
  });

  it('sends enabled=false for the deactivated situation', async () => {
    const { chamadas } = renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([])));
    await screen.findByText('Nenhum funcionário encontrado.');

    await userEvent.selectOptions(screen.getByLabelText('Situação'), 'Desativados');

    await waitFor(() => expect(ultimaConsulta(chamadas).get('enabled')).toBe('false'));
  });

  it('says no employee was found when the list is empty', async () => {
    renderApp(['INSTALLATION_CONFIGURE'], () => json(pagina([])));

    expect(await screen.findByText('Nenhum funcionário encontrado.')).toBeTruthy();
  });

  it('shows a service error and retries the list when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(['INSTALLATION_CONFIGURE'], () => {
      chamadasDaLista += 1;
      if (chamadasDaLista === 1) {
        return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      }
      return json(pagina([paulo]));
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Paulo Nunes')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('sends a signed-in account without INSTALLATION_CONFIGURE back to the home page', async () => {
    const { router, chamadas } = renderApp([], () => json(pagina([paulo])));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(chamadas).toHaveLength(0);
  });

  it('pages through the list and goes back to the first page when a filter changes', async () => {
    const { chamadas } = renderApp(['INSTALLATION_CONFIGURE'], (url) => {
      const page = Number(url.searchParams.get('page'));
      return json(page === 2 ? pagina([semSetor], 2, 2) : pagina([paulo], 1, 2));
    });

    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Anterior' }) as HTMLButtonElement).disabled).toBe(
      true,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(await screen.findByText('Página 2 de 2')).toBeTruthy();
    expect(chamadas.some((url) => url.includes('page=2'))).toBe(true);

    await userEvent.selectOptions(screen.getByLabelText('Setor'), SETOR_ID);
    await waitFor(() => expect(ultimaConsulta(chamadas).get('page')).toBe('1'));
    expect(await screen.findByText('Página 1 de 2')).toBeTruthy();
  });
});
