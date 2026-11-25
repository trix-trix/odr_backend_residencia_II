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

const NOTICE =
  'Guarde esta chave em local seguro. Ela é sua senha de retorno ao sistema, é exibida apenas uma vez e não pode ser recuperada.';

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
    const url = String(input);
    if (url === '/api/auth/session') return json(signedIn ? SIGNED_IN : SIGNED_OUT);
    if (url === '/api/auth/csrf') return json(CSRF);
    if (url === '/api/auth/anonymous') {
      signedIn = true;
      return json({ account: ANONYMOUS_ACCOUNT, accessKey: '48291037' }, 201);
    }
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
  it('offers the anonymous start and a link to the key login', async () => {
    stubApi();
    renderAt('/anonimo');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Continuar sem login' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar sem login' })).toBeTruthy();
    const link = screen.getByRole('link', { name: 'Já tenho uma chave' });
    expect(link.getAttribute('href')).toBe('/chave');
  });

  it('creates the account once and shows the access key with its notice', async () => {
    const fetchMock = stubApi();
    renderAt('/anonimo');

    await userEvent.click(await screen.findByRole('button', { name: 'Continuar sem login' }));

    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(screen.getByTestId('access-key').textContent).toBe('48291037');
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/anonymous',
      expect.objectContaining({ method: 'POST' }),
    );
    // The start screen is gone, so its link goes with it.
    expect(screen.queryByRole('link', { name: 'Já tenho uma chave' })).toBeNull();
  });

  it('keeps Continuar disabled until the key is marked as saved, then goes to the home page', async () => {
    stubApi();
    const router = renderAt('/anonimo');

    await userEvent.click(await screen.findByRole('button', { name: 'Continuar sem login' }));
    await screen.findByTestId('access-key');

    const next = screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Guardei minha chave' }));
    expect((screen.getByRole('button', { name: 'Continuar' }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});
