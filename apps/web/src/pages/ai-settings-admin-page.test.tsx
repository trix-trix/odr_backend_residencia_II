// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AdminAiSettingsResponse,
  AuthSessionResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const adminAccount: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'INSTALLATION',
  role: {
    id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
    code: 'ADMIN',
    name: 'Administradora',
    scope: 'INSTALLATION',
    permissions: ['INSTALLATION_CONFIGURE'],
  },
  permissions: ['INSTALLATION_CONFIGURE'],
};

const adminSession: AuthSessionResponse = {
  authenticated: true,
  account: adminAccount,
  company: { slug: 'acme', name: 'Acme Comércio' },
  staffSignIn: 'NONE',
};

const empty: AdminAiSettingsResponse = {
  enabled: false,
  provider: null,
  model: null,
  customBaseUrl: null,
  keyConfigured: false,
  keyHint: null,
  keyStorageAvailable: true,
  version: null,
};

const saved: AdminAiSettingsResponse = {
  enabled: true,
  provider: 'openai',
  model: 'gpt-4o-mini',
  customBaseUrl: null,
  keyConfigured: true,
  keyHint: 'abcd',
  keyStorageAvailable: true,
  version: 3,
};

interface Call {
  method: string;
  url: string;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(
  settings: AdminAiSettingsResponse,
  put: (body: Record<string, unknown>) => Response = (body) =>
    json({
      ...settings,
      ...body,
      apiKey: undefined,
      keyConfigured: true,
      keyHint: 'wxyz',
      version: (settings.version ?? -1) + 1,
    }),
) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = init?.body === undefined ? undefined : JSON.parse(String(init.body));
      calls.push({ method, url, body });
      if (url.includes('/api/auth/session')) return json(adminSession);
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url === '/api/ai/status') return json({ enabled: false, provider: 'disabled' });
      if (url === '/api/admin/ai-settings' && method === 'GET') return json(settings);
      if (url === '/api/admin/ai-settings' && method === 'PUT') {
        return put(body as Record<string, unknown>);
      }
      if (url === '/api/admin/ai-settings' && method === 'DELETE') {
        return new Response(null, { status: 204 });
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/inteligencia-artificial'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return calls;
}

const puts = (calls: Call[]) => calls.filter((c) => c.method === 'PUT').map((c) => c.body);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('AiSettingsAdminPage', () => {
  it('starts with the official endpoint and the default model, and saves the key once', async () => {
    const calls = renderPage(empty);

    await userEvent.click(await screen.findByRole('switch', { name: 'Usar sugestões de IA' }));
    expect(screen.getByText('https://api.openai.com/v1')).toBeTruthy();
    expect(screen.queryByLabelText('Endereço da API')).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText('Provedor'), 'anthropic');
    expect((screen.getByLabelText('Modelo') as HTMLInputElement).value).toBe('claude-haiku-4-5');
    await userEvent.type(screen.getByLabelText('Chave de API'), 'sk-ant-secret-1234');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));

    expect(await screen.findByText('Configuração de IA salva.')).toBeTruthy();
    expect(puts(calls)).toEqual([
      {
        enabled: true,
        provider: 'anthropic',
        model: 'claude-haiku-4-5',
        customBaseUrl: null,
        apiKey: 'sk-ant-secret-1234',
      },
    ]);
  });

  it('asks for the key before turning AI on without one', async () => {
    const calls = renderPage(empty);

    await userEvent.click(await screen.findByRole('switch', { name: 'Usar sugestões de IA' }));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));

    expect(await screen.findByText(/Informe a chave de API do provedor/)).toBeTruthy();
    expect(puts(calls)).toEqual([]);
  });

  it('keeps a saved key unless it is retyped, and sends the version read', async () => {
    const calls = renderPage(saved);

    expect(await screen.findByText(/terminada em abcd/)).toBeTruthy();
    expect((screen.getByLabelText('Chave de API') as HTMLInputElement).value).toBe('');
    await userEvent.clear(screen.getByLabelText('Modelo'));
    await userEvent.type(screen.getByLabelText('Modelo'), 'gpt-4.1-mini');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));

    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]).toEqual({
      enabled: true,
      provider: 'openai',
      model: 'gpt-4.1-mini',
      customBaseUrl: null,
      version: 3,
    });
  });

  it('unlocks the custom address behind its switch and asks for the key again', async () => {
    const calls = renderPage(saved);

    await userEvent.click(
      await screen.findByRole('switch', { name: 'Usar endereço personalizado' }),
    );
    await userEvent.type(
      screen.getByLabelText('Endereço da API'),
      'https://gateway.example.com/v1',
    );
    expect(screen.getByText(/informe a chave de novo/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));
    expect(await screen.findByText(/Informe a chave de API do provedor/)).toBeTruthy();
    expect(puts(calls)).toEqual([]);

    await userEvent.type(screen.getByLabelText('Chave de API'), 'sk-gateway-9999');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));
    await waitFor(() => expect(puts(calls)).toHaveLength(1));
    expect(puts(calls)[0]).toMatchObject({
      customBaseUrl: 'https://gateway.example.com/v1',
      apiKey: 'sk-gateway-9999',
    });
  });

  it('shows the API refusing a private address on the address field', async () => {
    renderPage(empty, () =>
      json(
        { message: 'The address must be a public host', fieldErrors: { customBaseUrl: 'x' } },
        400,
      ),
    );

    await userEvent.click(
      await screen.findByRole('switch', { name: 'Usar endereço personalizado' }),
    );
    await userEvent.type(screen.getByLabelText('Endereço da API'), 'https://intranet.example/v1');
    await userEvent.type(screen.getByLabelText('Chave de API'), 'sk-something-1');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar configuração' }));

    expect(await screen.findByText(/Endereços locais ou de rede interna/)).toBeTruthy();
  });

  it('offers to reload when someone else saved first', async () => {
    renderPage(saved, () =>
      json({ message: 'changed', fieldErrors: {}, code: 'VERSION_CONFLICT' }, 409),
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Salvar configuração' }));

    expect(await screen.findByText(/Outra pessoa alterou a configuração/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recarregar dados' })).toBeTruthy();
  });

  it('says when the server cannot store keys and disables the key field', async () => {
    renderPage({ ...empty, keyStorageAvailable: false });

    expect(await screen.findByText(/não está preparado para guardar chaves/)).toBeTruthy();
    expect((screen.getByLabelText('Chave de API') as HTMLInputElement).disabled).toBe(true);
  });

  it('removes the settings after a confirmation', async () => {
    const calls = renderPage(saved);

    await userEvent.click(await screen.findByRole('button', { name: 'Remover configuração' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sim, remover' }));

    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });
});
