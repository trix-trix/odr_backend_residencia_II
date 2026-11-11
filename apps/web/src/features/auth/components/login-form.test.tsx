// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse } from '@residencia/contracts';

import { login } from '@/features/auth/api';
import { ApiRequestError } from '@/lib/api/client';

import { LoginForm } from './login-form';

vi.mock('@/features/auth/api', () => ({
  login: vi.fn(),
  fetchSession: vi.fn(),
  fetchMe: vi.fn(),
  register: vi.fn(),
  registerAnonymous: vi.fn(),
  loginWithKey: vi.fn(),
  logout: vi.fn(),
}));

const conta: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

function renderForm(onSuccess = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  render(<LoginForm onSuccess={onSuccess} />, { wrapper });
  return { onSuccess };
}

afterEach(() => {
  cleanup();
  vi.mocked(login).mockReset();
});

describe('LoginForm', () => {
  it('shows field errors and does not call the API when the form is empty', async () => {
    renderForm();

    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Informe um e-mail válido.')).toBeTruthy();
    expect(screen.getByText('Preencha este campo.')).toBeTruthy();
    expect(screen.getByLabelText('E-mail').getAttribute('aria-invalid')).toBe('true');
    expect(login).not.toHaveBeenCalled();
  });

  it('sends the credentials and reports the account on success', async () => {
    vi.mocked(login).mockResolvedValue(conta);
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-muito-segura');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    // TanStack Query also passes a context argument, so only the body is compared.
    expect(vi.mocked(login).mock.calls[0]?.[0]).toEqual({
      email: 'ana@exemplo.com',
      password: 'senha-muito-segura',
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(conta));
  });

  it('shows a generic credentials message in an alert when the login is refused', async () => {
    vi.mocked(login).mockRejectedValue(
      new ApiRequestError(401, { message: 'x', fieldErrors: {}, code: 'INVALID_CREDENTIALS' }, 'x'),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-errada-123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    const alert = await screen.findByRole('alert');
    expect(
      within(alert).getByText('E-mail ou senha incorretos. Confira os dados e tente novamente.'),
    ).toBeTruthy();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('disables the submit button while the login is pending', async () => {
    let resolveLogin!: (account: AccountResponse) => void;
    vi.mocked(login).mockReturnValue(
      new Promise<AccountResponse>((resolve) => {
        resolveLogin = resolve;
      }),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await userEvent.type(screen.getByLabelText('Senha'), 'senha-muito-segura');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    const pending = await screen.findByRole('button', { name: /Entrando/ });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    resolveLogin(conta);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(conta));
  });
});
