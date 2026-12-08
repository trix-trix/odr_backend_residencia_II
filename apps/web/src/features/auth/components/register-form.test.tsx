// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as authApi from '@/features/auth/api';
import { ApiRequestError } from '@/lib/api/client';

import { RegisterForm } from './register-form';

vi.mock('@/features/auth/api', () => ({
  register: vi.fn(),
  login: vi.fn(),
  fetchSession: vi.fn(),
  fetchMe: vi.fn(),
  registerAnonymous: vi.fn(),
  loginWithKey: vi.fn(),
  logout: vi.fn(),
}));

const register = vi.mocked(authApi.register);

const account = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER' as const,
  anonymous: false,
  scope: 'SELF' as const,
  role: null,
  permissions: [],
};

const SHORT_PASSWORD_MESSAGE = 'Use pelo menos 12 caracteres.';

function renderForm(onRegistered = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <RegisterForm onRegistered={onRegistered} />
    </QueryClientProvider>,
  );
  return { onRegistered };
}

function fields() {
  return {
    name: screen.getByLabelText('Nome'),
    email: screen.getByLabelText('E-mail'),
    password: screen.getByLabelText('Senha'),
  };
}

beforeEach(() => {
  register.mockReset();
});

afterEach(cleanup);

describe('RegisterForm', () => {
  it('toggles password visibility from the keyboard without submitting', async () => {
    const user = userEvent.setup();
    renderForm();
    const { password } = fields();

    await user.type(password, 'senha-forte-2026');
    expect(password.getAttribute('type')).toBe('password');

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Mostrar senha' }));
    await user.keyboard('{Enter}');
    expect(password.getAttribute('type')).toBe('text');

    await user.keyboard(' ');
    expect(password.getAttribute('type')).toBe('password');
    expect((password as HTMLInputElement).value).toBe('senha-forte-2026');
    expect(register).not.toHaveBeenCalled();
  });

  it('shows the password rule as an error when the field is left with a short value', async () => {
    renderForm();
    const { password } = fields();
    expect(screen.getAllByText(SHORT_PASSWORD_MESSAGE)).toHaveLength(1);

    await userEvent.type(password, 'curta');
    await userEvent.tab();

    expect(password.getAttribute('aria-invalid')).toBe('true');
    // The fixed help text and the error both carry the same sentence.
    expect(screen.getAllByText(SHORT_PASSWORD_MESSAGE)).toHaveLength(2);
    expect(register).not.toHaveBeenCalled();
  });

  it('does not show an error on a field the user has not reached yet', async () => {
    renderForm();
    const { name, email, password } = fields();

    await userEvent.type(name, 'Ana');
    await userEvent.tab();

    expect(name.getAttribute('aria-invalid')).toBeNull();
    expect(email.getAttribute('aria-invalid')).toBeNull();
    expect(password.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText('Informe um e-mail válido.')).toBeNull();
    expect(screen.queryByText('Preencha este campo.')).toBeNull();
  });

  it('shows an error on every empty field after submitting without calling the API', async () => {
    renderForm();
    const { name, email, password } = fields();

    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(password.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Preencha este campo.')).toBeTruthy();
    expect(screen.getByText('Informe um e-mail válido.')).toBeTruthy();
    expect(register).not.toHaveBeenCalled();
  });

  it('moves focus to the first invalid field and announces the errors', async () => {
    renderForm();
    const { name, email } = fields();
    await userEvent.type(name, 'Maria');

    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    expect(document.activeElement).toBe(email);
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it('registers valid data and reports the created account', async () => {
    register.mockResolvedValue(account);
    const { onRegistered } = renderForm();
    const { name, email, password } = fields();

    await userEvent.type(name, 'Ana');
    await userEvent.type(email, 'ana@exemplo.com');
    await userEvent.type(password, 'senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    await waitFor(() => expect(onRegistered).toHaveBeenCalledWith(account));
    // TanStack Query also passes a context argument, so only the body is compared.
    expect(register.mock.calls[0]?.[0]).toEqual({
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: 'senha-forte-2026',
    });
  });

  it('shows the neutral message when the e-mail is already registered', async () => {
    register.mockRejectedValue(
      new ApiRequestError(
        409,
        { message: 'x', fieldErrors: {}, code: 'EMAIL_ALREADY_REGISTERED' },
        'x',
      ),
    );
    const { onRegistered } = renderForm();
    const { name, email, password } = fields();

    await userEvent.type(name, 'Ana');
    await userEvent.type(email, 'ana@exemplo.com');
    await userEvent.type(password, 'senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Não foi possível concluir o cadastro com esse e-mail. Tente outro ou entre na sua conta.',
    );
    expect(onRegistered).not.toHaveBeenCalled();
  });

  it('disables the submit button while the request is pending', async () => {
    let finish: (value: typeof account) => void = () => undefined;
    register.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    renderForm();
    const { name, email, password } = fields();

    await userEvent.type(name, 'Ana');
    await userEvent.type(email, 'ana@exemplo.com');
    await userEvent.type(password, 'senha-forte-2026');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    // The spinner's own "Loading" label is part of the accessible name.
    const pending = await screen.findByRole('button', { name: /Criando conta/ });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    finish(account);
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Criar conta' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });
});
