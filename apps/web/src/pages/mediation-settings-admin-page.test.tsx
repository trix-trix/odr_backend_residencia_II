// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  MediationSettingsResponse,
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(settings: MediationSettingsResponse) {
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/auth/session')) return json(adminSession);
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url === '/api/admin/mediation-settings' && method === 'GET') return json(settings);
      if (url === '/api/admin/mediation-settings' && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as Record<string, number>;
        puts.push(body);
        return json({ ...body, version: (settings.version ?? -1) + 1 });
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/administracao/prazos-de-mediacao'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return puts;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('MediationSettingsAdminPage', () => {
  it('shows the defaults and saves new deadlines', async () => {
    const puts = renderPage({ responseDays: 10, agreementAcceptanceDays: 10, version: null });

    const response = await screen.findByLabelText('Prazo para assumir uma mediação');
    expect((response as HTMLInputElement).value).toBe('10');
    await userEvent.clear(response);
    await userEvent.type(response, '3');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar prazos' }));

    expect(await screen.findByText('Prazos salvos.')).toBeTruthy();
    expect(puts).toEqual([{ responseDays: 3, agreementAcceptanceDays: 10 }]);
  });

  it('refuses a deadline outside 1 to 90 days without calling the API', async () => {
    const puts = renderPage({ responseDays: 10, agreementAcceptanceDays: 10, version: 2 });

    const acceptance = await screen.findByLabelText('Prazo para assinar um acordo');
    await userEvent.clear(acceptance);
    await userEvent.type(acceptance, '120');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar prazos' }));

    expect(await screen.findByText(/entre 1 e 90/)).toBeTruthy();
    expect(puts).toEqual([]);
  });
});
