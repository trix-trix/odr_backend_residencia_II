// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  CategoryResponse,
  SectorResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const SETOR_ID = '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54';
const CATEGORIA_ID = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';

const equipe: AccountResponse = {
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
    permissions: ['INSTALLATION_CONFIGURE'],
  },
  permissions: ['INSTALLATION_CONFIGURE'],
};

const sessaoEquipe: AuthSessionResponse = {
  authenticated: true,
  account: equipe,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const semPermissao: AuthSessionResponse = {
  authenticated: true,
  account: { ...equipe, role: null, permissions: [] },
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const categoria: CategoryResponse = {
  id: CATEGORIA_ID,
  name: 'Cobrança indevida',
  description: 'Valores cobrados a mais',
  defaultSectorId: SETOR_ID,
  defaultPriority: 'HIGH',
  enabled: true,
  version: 0,
};

const setor: SectorResponse = {
  id: SETOR_ID,
  name: 'Atendimento ao cliente',
  description: null,
  enabled: true,
  version: 0,
};

interface Chamada {
  url: string;
  method: string;
  body: unknown;
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Renders the whole app at `/administracao/categorias` against a fake API. */
function renderApp(
  opcoes: {
    sessao?: AuthSessionResponse;
    lista?: () => Response;
    criar?: () => Response;
    atualizar?: () => Response;
  } = {},
) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
      chamadas.push({ url, method, body });
      if (url.includes('/api/auth/session')) return json(opcoes.sessao ?? sessaoEquipe);
      if (url.includes('/api/auth/csrf')) {
        return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      }
      if (url === '/api/admin/categories' && method === 'GET') {
        return opcoes.lista ? opcoes.lista() : json([categoria]);
      }
      if (url === '/api/admin/categories' && method === 'POST') {
        return opcoes.criar ? opcoes.criar() : json(categoria);
      }
      if (url.startsWith('/api/admin/categories/') && method === 'PATCH') {
        return opcoes.atualizar ? opcoes.atualizar() : json(categoria);
      }
      if (url === '/api/company/sectors') return json([setor]);
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/categorias'] }),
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

describe('CategoriesAdminPage', () => {
  it('lists each category with its description, default sector and default priority', async () => {
    renderApp();

    expect(await screen.findByRole('heading', { level: 1, name: 'Categorias' })).toBeTruthy();
    expect(await screen.findByText('Cobrança indevida')).toBeTruthy();
    expect(screen.getByText('Valores cobrados a mais')).toBeTruthy();
    expect(screen.getByText('Setor padrão: Atendimento ao cliente')).toBeTruthy();
    expect(screen.getByText('Prioridade padrão: Alta')).toBeTruthy();
  });

  it('marks a disabled category and offers to enable it', async () => {
    renderApp({ lista: () => json([{ ...categoria, enabled: false }]) });

    expect(await screen.findByText('Desativada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ativar' })).toBeTruthy();
  });

  it('disables a category with a PATCH that sends only the enabled flag', async () => {
    const { chamadas } = renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'Desativar' }));

    await waitFor(() => expect(chamadas.some((c) => c.method === 'PATCH')).toBe(true));
    const patch = chamadas.find((c) => c.method === 'PATCH');
    expect(patch?.url).toBe(`/api/admin/categories/${CATEGORIA_ID}`);
    expect(patch?.body).toEqual({ enabled: false, version: 0 });
  });

  it('blocks an empty name in the create form and sends nothing', async () => {
    const { chamadas } = renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Preencha este campo.')).toBeTruthy();
    expect(chamadas.some((c) => c.method === 'POST')).toBe(false);
  });

  it('creates a category with null for the empty optional fields and closes the dialog', async () => {
    const { chamadas } = renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    await userEvent.type(screen.getByLabelText('Nome'), 'Entrega');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(chamadas.some((c) => c.method === 'POST')).toBe(true));
    const post = chamadas.find((c) => c.method === 'POST');
    expect(post?.body).toEqual({
      name: 'Entrega',
      description: null,
      defaultSectorId: null,
      defaultPriority: null,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens the edit form with the current values and saves the full body to the same id', async () => {
    const { chamadas } = renderApp();

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByLabelText('Nome') as HTMLInputElement).value).toBe(
      'Cobrança indevida',
    );
    expect(
      (within(dialog).getByLabelText('Descrição (opcional)') as HTMLTextAreaElement).value,
    ).toBe('Valores cobrados a mais');
    expect((within(dialog).getByLabelText('Setor padrão') as HTMLSelectElement).value).toBe(
      SETOR_ID,
    );
    expect((within(dialog).getByLabelText('Prioridade padrão') as HTMLSelectElement).value).toBe(
      'HIGH',
    );

    await userEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(chamadas.some((c) => c.method === 'PATCH')).toBe(true));
    const patch = chamadas.find((c) => c.method === 'PATCH');
    expect(patch?.url).toBe(`/api/admin/categories/${CATEGORIA_ID}`);
    expect(patch?.body).toEqual({
      name: 'Cobrança indevida',
      description: 'Valores cobrados a mais',
      defaultSectorId: SETOR_ID,
      defaultPriority: 'HIGH',
      version: 0,
    });
  });

  it('shows a conflict from the server inside the dialog and keeps it open', async () => {
    renderApp({ criar: () => json({ message: 'conflito', fieldErrors: {} }, 409) });

    await userEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
    await userEvent.type(screen.getByLabelText('Nome'), 'Entrega');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Essa ação não é possível no estado atual. Atualize a página e tente de novo.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('tells the administrator when someone else saved the category first', async () => {
    renderApp({
      atualizar: () => json({ message: 'changed', fieldErrors: {}, code: 'VERSION_CONFLICT' }, 409),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByText(
        'Outra pessoa alterou isto antes de você. Atualize a página para ver a versão mais recente.',
      ),
    ).toBeTruthy();
  });

  it('shows the empty state when there are no categories', async () => {
    renderApp({ lista: () => json([]) });

    expect(await screen.findByText('Nenhuma categoria cadastrada.')).toBeTruthy();
  });

  it('shows a service error for the list and retries when asked', async () => {
    let chamadasDaLista = 0;
    renderApp({
      lista: () => {
        chamadasDaLista += 1;
        return chamadasDaLista === 1
          ? json({ message: 'indisponivel', fieldErrors: {} }, 503)
          : json([categoria]);
      },
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Cobrança indevida')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('sends an account without INSTALLATION_CONFIGURE back to the home page', async () => {
    const { router } = renderApp({ sessao: semPermissao });

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('links back to the administration menu', async () => {
    renderApp();

    const link = await screen.findByRole('link', { name: 'Voltar para Administração' });
    expect(link.getAttribute('href')).toBe('/administracao');
  });
});
