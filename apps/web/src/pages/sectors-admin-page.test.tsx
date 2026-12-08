// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse, SectorResponse } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { notify } from '@/lib/notify';
import { createAppRouter } from '@/router';

const SETOR_ID = '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54';
const NOVO_ID = '9e8f7a66-1b2c-4d3e-8f40-5a6b7c8d9e01';

const setor: SectorResponse = {
  id: SETOR_ID,
  name: 'Atendimento ao cliente',
  description: 'Primeira linha de suporte',
  enabled: true,
  version: 0,
};

const papelGestora: NonNullable<AccountResponse['role']> = {
  id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  code: null,
  name: 'Gestora',
  scope: 'INSTALLATION',
  permissions: ['SECTOR_MANAGE'],
};

const conta: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'INSTALLATION',
  role: papelGestora,
  permissions: ['SECTOR_MANAGE'],
};

const contaSemPermissao: AccountResponse = {
  ...conta,
  role: { ...papelGestora, permissions: [] },
  permissions: [],
};

const gestoraDeSetor: AccountResponse = {
  ...conta,
  scope: 'SECTOR',
  sectorId: SETOR_ID,
  role: { ...papelGestora, scope: 'SECTOR' },
};

const outroSetor: SectorResponse = {
  id: '2a1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  name: 'Financeiro',
  description: null,
  enabled: true,
  version: 0,
};

const sessao: AuthSessionResponse = {
  authenticated: true,
  account: conta,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

interface Chamada {
  url: string;
  method: string;
  body: Record<string, unknown>;
}

function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The default answers: the sector list, a created sector, and a patched sector. */
function respostaPadrao({ method, body }: Chamada): Response {
  if (method === 'POST') {
    return json({
      id: NOVO_ID,
      name: body.name,
      description: body.description,
      enabled: true,
      version: 0,
    });
  }
  if (method === 'PATCH') return json({ ...setor, ...body });
  return json([setor]);
}

/** Renders the whole app at `/administracao/setores`; `resposta` answers the sector endpoints. */
function renderApp(
  conta: AccountResponse,
  resposta: (chamada: Chamada) => Response = respostaPadrao,
) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
      const chamada = { url, method, body };
      chamadas.push(chamada);
      if (url.includes('/api/auth/session')) {
        return json({ ...sessao, account: conta });
      }
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url.includes('/api/company/sectors')) return resposta(chamada);
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/setores'] }),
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

describe('SectorsAdminPage', () => {
  it('lists each sector with its name and description', async () => {
    renderApp(conta);

    expect(await screen.findByRole('heading', { level: 1, name: 'Setores' })).toBeTruthy();
    expect(await screen.findByText('Atendimento ao cliente')).toBeTruthy();
    expect(screen.getByText('Primeira linha de suporte')).toBeTruthy();
  });

  it('marks a disabled sector and offers to activate it', async () => {
    renderApp(conta, () => json([{ ...setor, enabled: false }]));

    expect(await screen.findByText('Desativado')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ativar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Desativar' })).toBeNull();
  });

  it('deactivates a sector with a PATCH of enabled false', async () => {
    const success = vi.spyOn(notify, 'success');
    const { chamadas } = renderApp(conta);

    await userEvent.click(await screen.findByRole('button', { name: 'Desativar' }));
    await waitFor(() => expect(success).toHaveBeenCalledWith('Setor desativado.'));

    await waitFor(() => {
      const patch = chamadas.find((chamada) => chamada.method === 'PATCH');
      expect(patch?.url).toContain(`/api/company/sectors/${SETOR_ID}`);
      expect(patch?.body).toEqual({ enabled: false, version: 0 });
    });
  });

  it('keeps the create dialog open with a message when the name is empty, and sends nothing', async () => {
    const { chamadas } = renderApp(conta);

    await userEvent.click(await screen.findByRole('button', { name: 'Novo setor' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Preencha este campo.')).toBeTruthy();
    expect(screen.getByLabelText('Nome').getAttribute('aria-invalid')).toBe('true');
    expect(chamadas.some((chamada) => chamada.method === 'POST')).toBe(false);

    await userEvent.type(screen.getByLabelText('Nome'), 'Jurídico');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      const post = chamadas.find((chamada) => chamada.method === 'POST');
      expect(post?.body).toEqual({ name: 'Jurídico', description: null });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens the edit dialog with the current values and saves to that sector', async () => {
    const { chamadas } = renderApp(conta);

    await userEvent.click(await screen.findByRole('button', { name: 'Editar' }));

    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByRole('heading', { name: 'Editar setor' })).toBeTruthy();
    const nome = within(dialogo).getByLabelText('Nome') as HTMLInputElement;
    expect(nome.value).toBe('Atendimento ao cliente');
    const descricao = within(dialogo).getByLabelText('Descrição (opcional)') as HTMLTextAreaElement;
    expect(descricao.value).toBe('Primeira linha de suporte');

    await userEvent.clear(nome);
    await userEvent.type(nome, 'Atendimento geral');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Salvar' }));

    await waitFor(() => {
      const patch = chamadas.find((chamada) => chamada.method === 'PATCH');
      expect(patch?.url).toContain(`/api/company/sectors/${SETOR_ID}`);
      expect(patch?.body).toEqual({
        name: 'Atendimento geral',
        description: 'Primeira linha de suporte',
        version: 0,
      });
    });
  });

  it('shows a conflict from the API inside the dialog and keeps it open', async () => {
    renderApp(conta, (chamada) =>
      chamada.method === 'POST'
        ? json({ message: 'duplicado', fieldErrors: {} }, 409)
        : respostaPadrao(chamada),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Novo setor' }));
    await userEvent.type(screen.getByLabelText('Nome'), 'Jurídico');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const dialogo = await screen.findByRole('dialog');
    const alerta = await within(dialogo).findByRole('alert');
    expect(alerta.textContent).toContain(
      'Essa ação não é possível no estado atual. Atualize a página e tente de novo.',
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('says so when there are no sectors yet', async () => {
    renderApp(conta, () => json([]));

    expect(await screen.findByText('Nenhum setor cadastrado.')).toBeTruthy();
  });

  it('shows a service error for the list and retries when asked', async () => {
    let chamadasDaLista = 0;
    renderApp(conta, (chamada) => {
      if (chamada.method !== 'GET') return respostaPadrao(chamada);
      chamadasDaLista += 1;
      if (chamadasDaLista === 1) return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      return json([setor]);
    });

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Atendimento ao cliente')).toBeTruthy();
    expect(chamadasDaLista).toBe(2);
  });

  it('offers a sector-scoped manager the controls of their own sector only', async () => {
    const { chamadas } = renderApp(gestoraDeSetor, (chamada) =>
      chamada.method === 'GET' ? json([setor, outroSetor]) : respostaPadrao(chamada),
    );

    const proprio = (await screen.findByText('Atendimento ao cliente')).closest('li')!;
    const outro = screen.getByText('Financeiro').closest('li')!;
    expect(screen.queryByRole('button', { name: 'Novo setor' })).toBeNull();
    expect(within(outro).queryByRole('button')).toBeNull();

    await userEvent.click(within(proprio).getByRole('button', { name: 'Editar' }));
    const dialogo = await screen.findByRole('dialog');
    expect((within(dialogo).getByLabelText('Nome') as HTMLInputElement).value).toBe(setor.name);
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(within(proprio).getByRole('button', { name: 'Desativar' }));
    await waitFor(() => {
      const patch = chamadas.find((chamada) => chamada.method === 'PATCH');
      expect(patch?.url).toContain(`/api/company/sectors/${SETOR_ID}`);
      expect(patch?.body).toEqual({ enabled: false, version: 0 });
    });
  });

  it('offers a sector-scoped manager without a sector no controls', async () => {
    renderApp({ ...gestoraDeSetor, sectorId: null }, () => json([setor, outroSetor]));

    expect(await screen.findByText('Atendimento ao cliente')).toBeTruthy();
    expect(screen.getByText('Financeiro')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Novo setor' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ativar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Desativar' })).toBeNull();
  });

  it('sends an account without SECTOR_MANAGE back to the home page', async () => {
    const { router } = renderApp(contaSemPermissao);

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('links back to the administration menu', async () => {
    renderApp(conta);

    const link = await screen.findByRole('link', { name: 'Voltar para Administração' });
    expect(link.getAttribute('href')).toBe('/administracao');
  });
});
