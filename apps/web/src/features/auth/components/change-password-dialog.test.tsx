// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as authApi from '@/features/auth/api';
import { ApiRequestError } from '@/lib/api/client';

import { ChangePasswordDialog } from './change-password-dialog';

vi.mock('@/features/auth/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/auth/api')>()),
  changePassword: vi.fn(),
}));

const changePassword = vi.mocked(authApi.changePassword);

function renderDialog() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ChangePasswordDialog open onOpenChange={vi.fn()} />
    </QueryClientProvider>,
  );
}

async function fill(current: string, next: string, confirmation = next) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Senha atual'), current);
  await user.type(screen.getByLabelText('Nova senha'), next);
  await user.type(screen.getByLabelText('Confirme a nova senha'), confirmation);
  await user.click(screen.getByRole('button', { name: 'Alterar senha' }));
}

beforeEach(() => {
  changePassword.mockReset();
});

afterEach(cleanup);

describe('ChangePasswordDialog', () => {
  it('sends both passwords and confirms the change', async () => {
    changePassword.mockResolvedValue(undefined);
    renderDialog();

    await fill('senha-antiga-longa', 'senha-nova-longa');

    expect(await screen.findByText('Senha alterada')).toBeTruthy();
    // TanStack Query passes its own context after the variables.
    expect(changePassword.mock.calls[0]?.[0]).toStrictEqual({
      currentPassword: 'senha-antiga-longa',
      newPassword: 'senha-nova-longa',
    });
  });

  it('says the current password is wrong on a 400', async () => {
    changePassword.mockRejectedValue(
      new ApiRequestError(
        400,
        { message: 'The current password is incorrect', fieldErrors: {} },
        'x',
      ),
    );
    renderDialog();

    await fill('senha-errada-aqui', 'senha-nova-longa');

    expect(await screen.findByText('A senha atual está incorreta.')).toBeTruthy();
    expect(screen.queryByText('Senha alterada')).toBeNull();
  });

  it('sends nothing when the confirmation differs', async () => {
    renderDialog();

    await fill('senha-antiga-longa', 'senha-nova-longa', 'outra-senha-longa');

    expect(screen.getByText('As senhas não conferem.')).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });
});
