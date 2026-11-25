// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse } from '@residencia/contracts';

import { loginWithKey } from '@/features/auth/api';
import { ApiRequestError } from '@/lib/api/client';

import { KeyLoginForm } from './key-login-form';

vi.mock('@/features/auth/api', () => ({
  loginWithKey: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  registerAnonymous: vi.fn(),
  fetchSession: vi.fn(),
  fetchMe: vi.fn(),
  logout: vi.fn(),
}));

const HELP = 'Por segurança, não é possível recuperar uma chave perdida.';
const NOT_FOUND =
  'Chave de acesso não encontrada. Confira os caracteres. Por segurança, não é possível recuperar uma chave perdida.';

const account: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: null,
  email: null,
  kind: 'CONSUMER',
  anonymous: true,
  scope: 'SELF',
  role: null,
  permissions: [],
};

function renderForm(onSuccess = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  render(<KeyLoginForm onSuccess={onSuccess} />, { wrapper });
  return { onSuccess };
}

function submitButton() {
  return screen.getByRole('button', { name: /Acessar meu caso|Verificando/ });
}

beforeEach(() => {
  vi.mocked(loginWithKey).mockReset();
});

afterEach(cleanup);

describe('KeyLoginForm', () => {
  it('shows the required-field message and does not call the API when submitted empty', async () => {
    renderForm();
    await userEvent.click(submitButton());

    expect(await screen.findByText('Preencha este campo.')).toBeTruthy();
    expect(loginWithKey).not.toHaveBeenCalled();
  });

  it('sends the trimmed key and reports the signed-in account', async () => {
    vi.mocked(loginWithKey).mockResolvedValue(account);
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Chave de acesso'), '48291037');
    await userEvent.click(submitButton());

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(account));
    // TanStack passes the mutation context as a second argument.
    expect(loginWithKey).toHaveBeenCalledWith({ key: '48291037' }, expect.anything());
  });

  it('shows the same message for an unknown key and does not sign in', async () => {
    vi.mocked(loginWithKey).mockRejectedValue(
      new ApiRequestError(401, { message: 'x', fieldErrors: {}, code: 'INVALID_ACCESS_KEY' }, 'x'),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Chave de acesso'), 'wrong-key');
    await userEvent.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(NOT_FOUND);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('keeps the recovery warning visible before any submission', () => {
    renderForm();

    const help = screen.getByText(HELP);
    expect(help).toBeTruthy();
    expect(screen.getByLabelText('Chave de acesso').getAttribute('aria-describedby')).toContain(
      help.id,
    );
  });

  it('disables the button and shows progress while the request is pending', async () => {
    let resolveLogin: (value: AccountResponse) => void = () => {};
    vi.mocked(loginWithKey).mockReturnValue(
      new Promise<AccountResponse>((resolve) => {
        resolveLogin = resolve;
      }),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Chave de acesso'), '48291037');
    await userEvent.click(submitButton());

    const pending = await screen.findByRole('button', { name: 'Verificando…' });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    resolveLogin(account);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(account));
  });
});
