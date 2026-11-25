// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const ANONYMOUS_ACCOUNT = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: null,
  email: null,
  kind: 'CONSUMER',
  anonymous: true,
  scope: 'SELF',
  role: null,
  permissions: [],
};

const SIGNED_OUT = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const SIGNED_IN = {
  authenticated: true,
  account: ANONYMOUS_ACCOUNT,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};
const CSRF = { headerName: 'X-CSRF-TOKEN', token: 't' };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers the API by URL. Once the anonymous account is created, the session reports it. */
function stubApi() {
  let signedIn = false;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const { pathname } = new URL(String(input), 'http://localhost');
    if (pathname === '/api/auth/session') return json(signedIn ? SIGNED_IN : SIGNED_OUT);
    if (pathname === '/api/auth/csrf') return json(CSRF);
    if (pathname === '/api/auth/anonymous') {
      signedIn = true;
      return json({ account: ANONYMOUS_ACCOUNT, accessKey: 'K7QM-4TXP-92HD' }, 201);
    }
    if (pathname === '/api/tickets') {
      return json({ data: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 0 } });
    }
    if (pathname === '/api/categories') return json([]);
    if (pathname === '/api/ai/status') return json({ enabled: false, provider: 'disabled' });
    return json({ message: 'unexpected request', fieldErrors: {} }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('AnonymousPage', () => {
  it('offers the anonymous start and a link to the code login', async () => {
    stubApi();
    renderAt('/anonimo');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Continuar sem login' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar sem login' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Já tenho um código' });
    expect(link.getAttribute('href')).toBe('/chave');
  });

  it('creates the anonymous account and goes straight to the new complaint flow without showing an upfront access key', async () => {
    const fetchMock = stubApi();
    const router = renderAt('/anonimo');

    await userEvent.click(await screen.findByRole('button', { name: 'Continuar sem login' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes/nova'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/anonymous',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(screen.queryByTestId('access-key')).toBeNull();
  });
});
