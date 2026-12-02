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
    session = { ...session, staffSignIn: 'SIMULATED' };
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
    const SIMULATION_TITLE = 'Entrar como funcionário (simulação do gov.br)';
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

    it('offers the simulated form, with its development-only note, when the session says so', async () => {
      session = { ...session, staffSignIn: 'SIMULATED' };
      stubServer();
      renderAt('/funcionarios');

      expect(await screen.findByRole('heading', { name: SIMULATION_TITLE })).toBeTruthy();
      expect(screen.getByText(/substitui o gov\.br apenas em desenvolvimento/)).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Gov\.br/ })).toBeNull();
    });

    it('sends the digits of a formatted CPF, refreshes the session and goes home', async () => {
      session = { ...session, staffSignIn: 'SIMULATED' };
      const fetchMock = stubServer({
        'POST /api/auth/simulated-staff-login': () => {
          session = { ...session, authenticated: true, account: funcionaria };
          return json(funcionaria);
        },
      });
      const router = renderAt('/funcionarios');

      await userEvent.type(await screen.findByLabelText('CPF'), '529.982.247-25');
      await userEvent.click(screen.getByRole('button', { name: 'Entrar como funcionário' }));

      await waitFor(() => expect(router.state.location.pathname).toBe('/'));
      const call = fetchMock.mock.calls.find(
        ([input, init]) =>
          String(input) === '/api/auth/simulated-staff-login' && init?.method === 'POST',
      );
      expect(JSON.parse(String(call?.[1]?.body))).toEqual({ cpf: '52998224725' });
      const sessionReads = fetchMock.mock.calls.filter(
        ([input, init]) => String(input) === '/api/auth/session' && init?.method === 'GET',
      );
      expect(sessionReads.length).toBeGreaterThan(1);
    });

    it('says the CPF is not staff of this company on a 401', async () => {
      session = { ...session, staffSignIn: 'SIMULATED' };
      stubServer({
        'POST /api/auth/simulated-staff-login': () =>
          json({ message: 'This CPF is not provisioned as staff for this company.' }, 401),
      });
      const router = renderAt('/funcionarios');

      await userEvent.type(await screen.findByLabelText('CPF'), '52998224725');
      await userEvent.click(screen.getByRole('button', { name: 'Entrar como funcionário' }));

      expect(
        await screen.findByText('CPF não cadastrado como funcionário desta empresa.'),
      ).toBeTruthy();
      expect(router.state.location.pathname).toBe('/funcionarios');
    });

    it('does not call the API for a CPF that fails its check digits', async () => {
      session = { ...session, staffSignIn: 'SIMULATED' };
      const fetchMock = stubServer();
      renderAt('/funcionarios');

      await userEvent.type(await screen.findByLabelText('CPF'), '123.456.789-00');
      await userEvent.click(screen.getByRole('button', { name: 'Entrar como funcionário' }));

      expect(await screen.findByText('Informe um CPF válido.')).toBeTruthy();
      expect(
        fetchMock.mock.calls.some(([input]) => String(input).includes('simulated-staff-login')),
      ).toBe(false);
    });

    it('keeps the Gov.br link when the session says GOVBR', async () => {
      window.history.pushState({}, '', '/e/acme/funcionarios');
      session = { ...session, staffSignIn: 'GOVBR' };
      stubServer();
      renderAt('/funcionarios');

      expect(
        await screen.findByRole('heading', { level: 1, name: 'Acesso de funcionários' }),
      ).toBeTruthy();
      const link = await screen.findByRole('link', { name: 'Entrar com Gov.br' });
      expect(link.getAttribute('href')).toBe('/oauth2/authorization/govbr?company=acme');
      expect(screen.queryByRole('heading', { name: SIMULATION_TITLE })).toBeNull();
      expect(screen.queryByLabelText('E-mail')).toBeNull();
      expect(screen.queryByLabelText('Senha')).toBeNull();
    });

    it('shows the unavailable notice when the session says NONE', async () => {
      window.history.pushState({}, '', '/e/acme/funcionarios');
      stubServer();
      renderAt('/funcionarios');

      expect(
        await screen.findByText('O acesso de funcionários está indisponível nesta empresa.'),
      ).toBeTruthy();
      expect(screen.queryByRole('link', { name: /Gov\.br/ })).toBeNull();
      expect(screen.queryByRole('heading', { name: SIMULATION_TITLE })).toBeNull();
      expect(screen.queryByLabelText('CPF')).toBeNull();
    });
  });
});
