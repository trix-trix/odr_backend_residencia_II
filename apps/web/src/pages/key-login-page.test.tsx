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

const NOT_FOUND =
  'Chave de acesso não encontrada. Confira os caracteres. Por segurança, não é possível recuperar uma chave perdida.';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers the API by URL. A successful key login makes the session report the account. */
function stubApi(
  keyResponse: () => Response,
  lookupResponse?: (url: string) => Response | Promise<Response>,
) {
  let signedIn = false;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/auth/session') return json(signedIn ? SIGNED_IN : SIGNED_OUT);
    if (url === '/api/auth/csrf') return json(CSRF);
    if (url === '/api/auth/key') {
      const response = keyResponse();
      if (response.ok) signedIn = true;
      return response;
    }
    if (url.startsWith('/api/tickets/by-code/')) {
      if (lookupResponse) return lookupResponse(url);
      if (url.endsWith('K7QM-4TXP-92HD'))
        return json(
          {
            id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
            trackingCode: 'K7QM-4TXP-92HD',
            type: 'RECLAMACAO',
            status: 'SUBMITTED',
            priority: null,
            problem: 'Teste',
            categoryId: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
            categoryName: 'Geral',
            sectorId: null,
            assigneeId: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            details: null,
            incidentDate: null,
            involved: null,
            proposedSolution: null,
            resolutionPath: null,
            resolution: null,
            resolvedAt: null,
            closedAt: null,
            sectorName: null,
            assignee: null,
          },
          200,
        );
      return json({ message: 'not found', fieldErrors: {} }, 404);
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

describe('KeyLoginPage', () => {
  it('shows the heading and the links to anonymous access and to e-mail sign-in', async () => {
    stubApi(() => json(ANONYMOUS_ACCOUNT));
    renderAt('/chave');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Informar chave de acesso' }),
    ).toBeTruthy();
    // The root layout's navigation repeats this link, so every match must point to the same route.
    const anonymousLinks = screen.getAllByRole('link', { name: 'Continuar sem login' });
    expect(anonymousLinks.length).toBeGreaterThan(0);
    for (const link of anonymousLinks) expect(link.getAttribute('href')).toBe('/anonimo');
    expect(screen.getByRole('link', { name: 'Entrar com e-mail' }).getAttribute('href')).toBe(
      '/entrar',
    );
  });

  it('sends the key and goes to the home page once the account is signed in', async () => {
    const fetchMock = stubApi(() => json(ANONYMOUS_ACCOUNT, 200));
    const router = renderAt('/chave');

    await userEvent.type(await screen.findByLabelText('Chave de acesso'), '48291037');
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/key',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ key: '48291037' }) }),
    );
  });

  it('shows the not-found message for an unknown key and stays on the page', async () => {
    stubApi(() => json({ message: 'x', fieldErrors: {}, code: 'INVALID_ACCESS_KEY' }, 401));
    const router = renderAt('/chave');

    await userEvent.type(await screen.findByLabelText('Chave de acesso'), 'wrong-key');
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(NOT_FOUND);
    expect(router.state.location.pathname).toBe('/chave');
  });

  it('looks up the optional tracking code after validating the key', async () => {
    const fetchMock = stubApi(() => json(ANONYMOUS_ACCOUNT, 200));
    const router = renderAt('/chave');
    await userEvent.type(await screen.findByLabelText('Chave de acesso'), '48291037');
    await userEvent.type(
      screen.getByLabelText('Código de acompanhamento (opcional)'),
      ' k7qm-4txp-92hd ',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        '/reclamacoes/3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tickets/by-code/K7QM-4TXP-92HD',
      expect.anything(),
    );
  });

  it('sends a signed-in consumer to their list when the optional code is unreadable', async () => {
    stubApi(() => json(ANONYMOUS_ACCOUNT, 200));
    const router = renderAt('/chave');
    await userEvent.type(await screen.findByLabelText('Chave de acesso'), '48291037');
    await userEvent.type(screen.getByLabelText('Código de acompanhamento (opcional)'), 'NOPE');
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes'));
    expect(router.state.location.search).toEqual({ codigoNaoEncontrado: 'NOPE' });
  });

  it('sends a signed-in consumer to their list with erroConsultaCodigo when lookup fails cleanly', async () => {
    stubApi(
      () => json(ANONYMOUS_ACCOUNT, 200),
      () => json({ message: 'indisponivel', fieldErrors: {} }, 503),
    );
    const router = renderAt('/chave');
    const codeInput = await screen.findByLabelText('Código de acompanhamento (opcional)');
    const describedById = codeInput.getAttribute('aria-describedby');
    expect(describedById).toBeTruthy();
    expect(document.getElementById(describedById!)?.textContent).toContain(
      'Para ir direto a um caso específico após validar a chave.',
    );

    await userEvent.type(screen.getByLabelText('Chave de acesso'), '48291037');
    await userEvent.type(codeInput, 'k7qm-4txp-92hd');
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes'));
    expect(router.state.location.search).toEqual({ erroConsultaCodigo: 'K7QM-4TXP-92HD' });
  });

  it('keeps the submit button disabled while the post-login tracking-code lookup is in flight', async () => {
    let finishLookup!: (res: Response) => void;
    stubApi(
      () => json(ANONYMOUS_ACCOUNT, 200),
      () =>
        new Promise<Response>((resolve) => {
          finishLookup = resolve;
        }),
    );
    const router = renderAt('/chave');
    await userEvent.type(await screen.findByLabelText('Chave de acesso'), '48291037');
    await userEvent.type(
      screen.getByLabelText('Código de acompanhamento (opcional)'),
      'K7QM-4TXP-92HD',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Acessar meu caso' }));

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: /Verificando/ }) as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });
    finishLookup(json({ message: 'not found', fieldErrors: {} }, 404));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes'));
  });
});
