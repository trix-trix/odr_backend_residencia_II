// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AuthSessionResponse } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const TOKEN = 'A'.repeat(43);
const NEW_PASSWORD = 'uma-senha-bem-longa';

const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

interface Chamada {
  key: string;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubServer(extra: Record<string, () => Response> = {}) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${String(input)}`;
      chamadas.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const route = extra[key];
      if (route) return route();
      if (key === 'GET /api/auth/session') return json(visitante);
      if (key === 'GET /api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      return json({ message: 'Não encontrado', fieldErrors: {} }, 404);
    }),
  );
  return chamadas;
}

function renderAt(url: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [url] }));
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
  window.history.replaceState(null, '', '/');
});

describe('ForgotPasswordPage', () => {
  it('is linked from the sign-in page', async () => {
    stubServer();
    renderAt('/entrar');

    const link = await screen.findByRole('link', { name: 'Esqueci minha senha' });
    expect(link.getAttribute('href')).toBe('/esqueci-senha');
  });

  it('sends the e-mail and answers without saying whether an account exists', async () => {
    const chamadas = stubServer({
      'POST /api/auth/password-reset/request': () => new Response(null, { status: 204 }),
    });
    renderAt('/esqueci-senha');

    await userEvent.type(await screen.findByLabelText('E-mail da conta'), 'ana@exemplo.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));

    expect(
      await screen.findByText(/Se houver uma conta com o e-mail ana@exemplo.com/),
    ).toBeTruthy();
    expect(chamadas.find((c) => c.key === 'POST /api/auth/password-reset/request')?.body).toEqual({
      email: 'ana@exemplo.com',
    });
  });

  it('checks the e-mail before sending anything', async () => {
    const chamadas = stubServer();
    renderAt('/esqueci-senha');

    await userEvent.type(await screen.findByLabelText('E-mail da conta'), 'nao-e-email');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));

    expect(chamadas.some((c) => c.key.startsWith('POST'))).toBe(false);
  });
});

describe('ResetPasswordPage', () => {
  it('takes the token from the fragment, clears it, and sends the new password', async () => {
    window.history.replaceState(null, '', `/e/acme/redefinir-senha#token=${TOKEN}`);
    const chamadas = stubServer({
      'POST /api/auth/password-reset/confirm': () => new Response(null, { status: 204 }),
    });
    const router = renderAt('/redefinir-senha');

    await userEvent.type(await screen.findByLabelText('Nova senha'), NEW_PASSWORD);
    expect(window.location.hash).toBe('');
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), NEW_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(await screen.findByText('Senha alterada. Entre com a nova senha.')).toBeTruthy();
    expect(chamadas.find((c) => c.key === 'POST /api/auth/password-reset/confirm')?.body).toEqual({
      token: TOKEN,
      password: NEW_PASSWORD,
    });
  });

  it('refuses two different passwords without calling the API', async () => {
    window.history.replaceState(null, '', `/e/acme/redefinir-senha#token=${TOKEN}`);
    const chamadas = stubServer();
    renderAt('/redefinir-senha');

    await userEvent.type(await screen.findByLabelText('Nova senha'), NEW_PASSWORD);
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), `${NEW_PASSWORD}x`);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));

    expect(await screen.findByText('As senhas não são iguais.')).toBeTruthy();
    expect(chamadas.some((c) => c.key.startsWith('POST'))).toBe(false);
  });

  it('says the link no longer works when the API refuses the token', async () => {
    window.history.replaceState(null, '', `/e/acme/redefinir-senha#token=${TOKEN}`);
    stubServer({
      'POST /api/auth/password-reset/confirm': () =>
        json({ message: 'This reset link is invalid or has expired', fieldErrors: {} }, 400),
    });
    renderAt('/redefinir-senha');

    await userEvent.type(await screen.findByLabelText('Nova senha'), NEW_PASSWORD);
    await userEvent.type(screen.getByLabelText('Repita a nova senha'), NEW_PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));

    expect(await screen.findByText(/Este link não vale mais/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Pedir um novo link' })).toBeTruthy();
  });

  it('shows the same message when the address carries no token', async () => {
    stubServer();
    renderAt('/redefinir-senha');

    expect(await screen.findByText(/Este link não vale mais/)).toBeTruthy();
    expect(screen.queryByLabelText('Nova senha')).toBeNull();
  });
});
