// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse } from '@residencia/contracts';

import { ApiRequestError } from '@/lib/api/client';
import * as authApi from '../api';
import { authKeys } from '../queries';
import { UpgradeAccountForm } from './upgrade-account-form';

const upgradedAccount: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Maria Silva',
  email: 'maria@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  sectorId: null,
  role: null,
  permissions: [],
};

function renderForm(onUpgraded = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
  render(
    <QueryClientProvider client={queryClient}>
      <UpgradeAccountForm onUpgraded={onUpgraded} />
    </QueryClientProvider>,
  );
  return { onUpgraded, invalidateSpy };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('UpgradeAccountForm', () => {
  it('warns that the anonymous access code will be revoked and validates inputs before submitting', async () => {
    const user = userEvent.setup();
    const upgradeSpy = vi.spyOn(authApi, 'upgradeAnonymousAccount');
    renderForm();

    expect(
      screen.getByText(/código de acesso anônimo anterior será revogado permanentemente/i),
    ).toBeTruthy();

    await user.type(screen.getByLabelText('Nome'), 'Maria Silva');
    await user.type(screen.getByLabelText('E-mail'), 'maria@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'curta');
    await user.click(screen.getByRole('button', { name: 'Identificar minha conta' }));

    expect(upgradeSpy).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Senha').getAttribute('aria-invalid')).toBe('true');
  });

  it('submits valid credentials, invalidates session cache and notifies parent', async () => {
    const user = userEvent.setup();
    const upgradeSpy = vi
      .spyOn(authApi, 'upgradeAnonymousAccount')
      .mockResolvedValue(upgradedAccount);
    const { onUpgraded, invalidateSpy } = renderForm();

    await user.type(screen.getByLabelText('Nome'), 'Maria Silva');
    await user.type(screen.getByLabelText('E-mail'), 'maria@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'uma-senha-bem-segura-123');
    await user.click(screen.getByRole('button', { name: 'Identificar minha conta' }));

    await waitFor(() => {
      expect(upgradeSpy).toHaveBeenCalledTimes(1);
    });
    expect(upgradeSpy.mock.calls[0]?.[0]).toStrictEqual({
      name: 'Maria Silva',
      email: 'maria@exemplo.com',
      password: 'uma-senha-bem-segura-123',
    });
    expect(onUpgraded).toHaveBeenCalledWith(upgradedAccount);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: authKeys.session });
  });

  it('shows server conflict error when the email is already registered', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'upgradeAnonymousAccount').mockRejectedValue(
      new ApiRequestError(
        409,
        {
          message: 'An account with this email already exists',
          fieldErrors: {},
        },
        'An account with this email already exists',
      ),
    );
    const { onUpgraded } = renderForm();

    await user.type(screen.getByLabelText('Nome'), 'Maria Silva');
    await user.type(screen.getByLabelText('E-mail'), 'existente@exemplo.com');
    await user.type(screen.getByLabelText('Senha'), 'uma-senha-bem-segura-123');
    await user.click(screen.getByRole('button', { name: 'Identificar minha conta' }));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onUpgraded).not.toHaveBeenCalled();
  });
});
