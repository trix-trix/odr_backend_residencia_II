// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse, RoleDetail } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const gestora: AccountResponse = {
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
    permissions: ['INSTALLATION_CONFIGURE', 'STAFF_PERMISSIONS'],
  },
  permissions: ['INSTALLATION_CONFIGURE', 'STAFF_PERMISSIONS'],
};

const semPermissao: AccountResponse = {
  ...gestora,
  permissions: ['STAFF_VIEW', 'STAFF_PERMISSIONS'],
};

const mediador: RoleDetail = {
  id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  code: 'MEDIATOR',
  name: 'Mediador',
  scope: 'SECTOR',
  permissions: ['MEDIATION_CONDUCT', 'TICKET_RESPOND'],
  description: 'Conduz as mediações',
  systemRole: true,
  version: 0,
};

const atendente: RoleDetail = {
  id: '9e8f4a77-2b6d-4c5e-8da7-8dbf6e4b3c76',
  code: null,
  name: 'Atendente',
  scope: 'SELF',
  permissions: ['TICKET_RESPOND'],
  description: null,
  systemRole: false,
  version: 0,
};

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Respostas = {
  conta: AccountResponse | null;
  cargos: () => Response;
  atualiza?: (url: string, init: RequestInit) => Response;
};

/** Renders the whole app at `/administracao/cargos`; unknown URLs answer 404. */
function renderApp(respostas: Respostas) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      chamadas.push({ url, init });
      if (url.includes('/api/auth/session')) {
        const sessao: AuthSessionResponse =
          respostas.conta === null
            ? {
                authenticated: false,
                account: null,
                company: { slug: 'acme', name: 'Acme' },
                staffSignIn: 'NONE',
              }
            : {
                authenticated: true,
                account: respostas.conta,
                company: { slug: 'acme', name: 'Acme' },
                staffSignIn: 'NONE',
              };
        return json(sessao);
      }
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url.endsWith('/api/admin/roles') && (init.method ?? 'GET') === 'GET') {
        return respostas.cargos();
      }
      if (url.includes('/api/admin/roles/') && respostas.atualiza) {
        return respostas.atualiza(url, init);
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/cargos'] }),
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

describe('RolesAdminPage', () => {
  it('lists the roles with scope, permission count and the system-role seal', async () => {
    renderApp({ conta: gestora, cargos: () => json([mediador, atendente]) });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cargos e permissões' }),
    ).toBeTruthy();
    const cardDe = async (nome: string) =>
      within(
        (await screen.findByRole('heading', { level: 2, name: nome })).closest('li') as HTMLElement,
      );

    const primeiro = await cardDe('Mediador');
    expect(primeiro.getByText('Mediador')).toBeTruthy();
    expect(primeiro.getByText('Cargo do sistema')).toBeTruthy();
    expect(primeiro.getByText('Conduz as mediações')).toBeTruthy();
    expect(primeiro.getByText('Alcance: Do setor')).toBeTruthy();
    expect(primeiro.getByText('2 permissões')).toBeTruthy();

    const segundo = await cardDe('Atendente');
    expect(segundo.getByText('Atendente')).toBeTruthy();
    expect(segundo.queryByText('Cargo do sistema')).toBeNull();
    expect(segundo.getByText('Alcance: Somente os próprios')).toBeTruthy();
    expect(segundo.getByText('1 permissão')).toBeTruthy();
  });

  it('shows the fixed warning above the list', async () => {
    renderApp({ conta: gestora, cargos: () => json([mediador]) });

    const aviso = await screen.findByRole('note');
    expect(aviso.textContent).toContain('Alterar um cargo muda o acesso de todos que o têm.');
  });

  it('opens the edit dialog and saves the changed name with PATCH', async () => {
    const atualizados: { url: string; corpo: unknown }[] = [];
    const { chamadas } = renderApp({
      conta: gestora,
      cargos: () => json([mediador, atendente]),
      atualiza: (url, init) => {
        atualizados.push({ url, corpo: JSON.parse(String(init.body)) });
        return json({ ...atendente, name: 'Atendente sênior' });
      },
    });

    const editar = await screen.findAllByRole('button', { name: 'Editar' });
    await userEvent.click(editar[1] as HTMLElement);

    const dialogo = await screen.findByRole('dialog', { name: 'Editar cargo' });
    const nome = within(dialogo).getByLabelText('Nome');
    await userEvent.clear(nome);
    await userEvent.type(nome, 'Atendente sênior');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(atualizados).toEqual([
      {
        url: `/api/admin/roles/${atendente.id}`,
        corpo: { name: 'Atendente sênior', description: null, scope: 'SELF', version: 0 },
      },
    ]);
    expect(chamadas.some((chamada) => chamada.init.method === 'PATCH')).toBe(true);
  });

  it('shows the empty state when there are no roles', async () => {
    renderApp({ conta: gestora, cargos: () => json([]) });

    expect(await screen.findByText('Nenhum cargo cadastrado.')).toBeTruthy();
  });

  it('shows a service error and retries the list on "Tentar de novo"', async () => {
    let chamadasDaLista = 0;
    renderApp({
      conta: gestora,
      cargos: () => {
        chamadasDaLista += 1;
        if (chamadasDaLista === 1) return json({ message: 'indisponivel', fieldErrors: {} }, 503);
        return json([mediador]);
      },
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(within(alerta).getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Mediador')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('sends an account without INSTALLATION_CONFIGURE to the home page', async () => {
    const { router } = renderApp({ conta: semPermissao, cargos: () => json([mediador]) });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
