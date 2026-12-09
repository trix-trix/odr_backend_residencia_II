// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

import { createAppRouter } from '@/router';
import { resetCsrfToken } from '@/lib/api/client';

const conta: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

let session: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers by method and URL; the login route also signs the visitor in, as the server does. */
function stubServer(extra: Record<string, () => Response> = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${String(input)}`;
    const route = extra[key];
    if (route) return route();
    if (key === 'GET /api/auth/session') return json(session);
    if (key === 'GET /api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
    return json({ message: 'Não encontrado' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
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
  session = {
    authenticated: false,
    account: null,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
  };
});

describe('LoginPage', () => {
  it('offers account creation and the portal while keeping staff and case access separate', async () => {
    stubServer();
    renderAt('/entrar');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Bem-vindo de volta' }),
    ).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Criar conta' }).getAttribute('href')).toBe('/cadastro');
    expect(main.getByRole('link', { name: 'Voltar ao portal' }).getAttribute('href')).toBe('/');
    expect(main.queryByRole('link', { name: 'Continuar sem login' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Já tenho um código' })).toBeNull();
    expect(main.queryByLabelText('CPF')).toBeNull();
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('link', { name: 'Acesso de funcionários' }).getAttribute('href')).toBe(
      '/funcionarios',
    );
  });

  it('lets the consumer show and hide their password without submitting', async () => {
    const fetchMock = stubServer();
    renderAt('/entrar');
    const password = await screen.findByLabelText('Senha');
    await userEvent.type(password, 'minha-senha');
    expect(password.getAttribute('type')).toBe('password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(password.getAttribute('type')).toBe('text');
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(password.getAttribute('type')).toBe('password');
    expect((password as HTMLInputElement).value).toBe('minha-senha');
    expect(fetchMock.mock.calls.some(([input]) => input === '/api/auth/login')).toBe(false);
  });

  it('confirms a new account when arriving with registered=true', async () => {
    stubServer();
    renderAt('/entrar?registered=true');

    expect(await screen.findByText('Conta criada. Entre para continuar.')).toBeTruthy();
  });

  it('explains an expired session when arriving with expired=true', async () => {
    stubServer();
    renderAt('/entrar?expired=true');

    expect(
      await screen.findByText('Sua sessão expirou. Entre novamente para continuar de onde parou.'),
    ).toBeTruthy();
  });

  it('shows neither notice without those search parameters', async () => {
    stubServer();
    renderAt('/entrar');

    await screen.findByRole('heading', { level: 1, name: 'Bem-vindo de volta' });
    expect(screen.queryByText('Conta criada. Entre para continuar.')).toBeNull();
    expect(
      screen.queryByText('Sua sessão expirou. Entre novamente para continuar de onde parou.'),
    ).toBeNull();
  });

  it('signs in, then leaves for the home page', async () => {
    const fetchMock = stubServer({
      'POST /api/auth/login': () => {
        session = {
          authenticated: true,
          account: conta,
          company: { slug: 'acme', name: 'Acme' },
          staffSignIn: 'NONE',
        };
        return json(conta);
      },
    });
    const router = renderAt('/entrar');

    await userEvent.type(await screen.findByLabelText('E-mail'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-muito-segura');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    const login = fetchMock.mock.calls.find(
      ([input, init]) => String(input) === '/api/auth/login' && init?.method === 'POST',
    );
    expect(login).toBeDefined();
    expect(JSON.parse(String(login?.[1]?.body))).toEqual({
      email: 'ana@exemplo.com',
      password: 'senha-muito-segura',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  describe('staff sign-in', () => {
    const funcionaria: AccountResponse = {
      ...conta,
      id: '9d1c7e52-3a44-4f0b-8f6e-0b7c2a1d5e33',
      name: 'Gerente Demo',
      email: null,
      kind: 'EMPLOYEE',
      scope: 'SECTOR',
    };

    afterEach(() => {
      window.history.pushState({}, '', '/');
    });

    const fillAndSubmit = async (cpf: string, password: string) => {
      await userEvent.type(await screen.findByLabelText('CPF'), cpf);
      if (password) await userEvent.type(screen.getByLabelText('Senha'), password);
      await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    };

    it('asks for CPF and password, without Gov.br when the installation has none', async () => {
      stubServer();
      renderAt('/funcionarios');

      expect(await screen.findByRole('form', { name: 'Entrar como funcionário' })).toBeTruthy();
      expect(screen.getByLabelText('CPF')).toBeTruthy();
      expect(screen.getByLabelText('Senha')).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Gov\.br/ })).toBeNull();
    });

    it('sends the digits of a formatted CPF with the password, refreshes the session and goes home', async () => {
      const fetchMock = stubServer({
        'POST /api/auth/staff-login': () => {
          session = { ...session, authenticated: true, account: funcionaria };
          return json(funcionaria);
        },
      });
      const router = renderAt('/funcionarios');

      await fillAndSubmit('529.982.247-25', 'senha-muito-segura');

      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
      const call = fetchMock.mock.calls.find(
        ([input, init]) => String(input) === '/api/auth/staff-login' && init?.method === 'POST',
      );
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({
        cpf: '52998224725',
        password: 'senha-muito-segura',
      });
      const sessionReads = fetchMock.mock.calls.filter(
        ([input, init]) => String(input) === '/api/auth/session' && init?.method === 'GET',
      );
      expect(sessionReads.length).toBeGreaterThan(1);
    });

    it('gives one message for any refused login on a 401', async () => {
      stubServer({
        'POST /api/auth/staff-login': () => json({ message: 'Invalid CPF or password' }, 401),
      });
      const router = renderAt('/funcionarios');

      await fillAndSubmit('52998224725', 'senha-errada-aqui');

      expect(await screen.findByText('CPF ou senha incorretos.')).toBeTruthy();
      expect(router.state.location.pathname).toBe('/funcionarios');
    });

    it('does not call the API for a CPF that fails its check digits or a missing password', async () => {
      const fetchMock = stubServer();
      renderAt('/funcionarios');

      await fillAndSubmit('123.456.789-00', '');

      expect(await screen.findByText('Informe um CPF válido.')).toBeTruthy();
      expect(screen.getByText('Informe sua senha.')).toBeTruthy();
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes('staff-login'))).toBe(
        false,
      );
    });

    it('adds the Gov.br link when the session says GOVBR', async () => {
      window.history.pushState({}, '', '/e/acme/funcionarios');
      session = { ...session, staffSignIn: 'GOVBR' };
      stubServer();
      renderAt('/funcionarios');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Acesso de funcionários' }),
      ).toBeTruthy();
      const link = await screen.findByRole('link', { name: 'Entrar com Gov.br' });
      expect(link.getAttribute('href')).toBe('/oauth2/authorization/govbr?company=acme');
      expect(screen.getByLabelText('CPF')).toBeTruthy();
      expect(screen.queryByLabelText('E-mail')).toBeNull();
    });
  });
});
