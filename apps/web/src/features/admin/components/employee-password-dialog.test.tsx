// @vitest-environment jsdom
import type { EmployeeResponse } from '@residencia/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as adminApi from '@/features/admin/api';

import { EmployeePasswordDialog } from './employee-password-dialog';

vi.mock('@/features/admin/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/admin/api')>()),
  setEmployeePassword: vi.fn(),
}));

const setEmployeePassword = vi.mocked(adminApi.setEmployeePassword);

const employee: EmployeeResponse = {
  id: '8d7e3f66-1a5c-4b4d-8fc6-7cae5d3a2b65',
  name: 'Paulo Nunes',
  email: null,
  roleId: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  roleName: 'Atendente',
  sectorId: null,
  sectorName: null,
  enabled: true,
  createdAt: new Date(2026, 8, 1, 9, 0).toISOString(),
  version: 3,
};

function renderDialog() {
  const onOpenChange = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <EmployeePasswordDialog employee={employee} onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return { onOpenChange };
}

beforeEach(() => {
  setEmployeePassword.mockReset();
});

afterEach(cleanup);

describe('EmployeePasswordDialog', () => {
  it('sends the new password with the version it read, then closes', async () => {
    const user = userEvent.setup();
    setEmployeePassword.mockResolvedValue({ ...employee, version: 4 });
    const { onOpenChange } = renderDialog();

    expect(screen.getByText(/Nova senha de Paulo Nunes/)).toBeTruthy();
    await user.type(screen.getByLabelText('Nova senha'), 'senha-nova-longa');
    await user.type(screen.getByLabelText('Confirme a nova senha'), 'senha-nova-longa');
    await user.click(screen.getByRole('button', { name: 'Definir senha' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(setEmployeePassword).toHaveBeenCalledWith(employee.id, {
      password: 'senha-nova-longa',
      version: 3,
    });
  });

  it('sends nothing for a short password or a mismatched confirmation', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();

    await user.type(screen.getByLabelText('Nova senha'), 'curta');
    await user.type(screen.getByLabelText('Confirme a nova senha'), 'outra');
    await user.click(screen.getByRole('button', { name: 'Definir senha' }));

    expect(screen.getByText('Use pelo menos 12 caracteres.')).toBeTruthy();
    expect(screen.getByText('As senhas não conferem.')).toBeTruthy();
    expect(setEmployeePassword).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});
