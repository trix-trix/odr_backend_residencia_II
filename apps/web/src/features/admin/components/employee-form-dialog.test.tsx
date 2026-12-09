// @vitest-environment jsdom
import type { EmployeeResponse, RoleDetail, SectorResponse } from '@residencia/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import * as adminApi from '@/features/admin/api';
import { ApiRequestError } from '@/lib/api/client';

import { EmployeeFormDialog, type EmployeeFormDialogProps } from './employee-form-dialog';

vi.mock('@/features/admin/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/admin/api')>()),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
}));

const createEmployee = vi.mocked(adminApi.createEmployee);
const updateEmployee = vi.mocked(adminApi.updateEmployee);

const role: RoleDetail = {
  id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  code: null,
  name: 'Atendente',
  scope: 'SECTOR',
  permissions: ['TICKET_RESPOND'],
  description: null,
  systemRole: false,
  version: 0,
};

const sector: SectorResponse = {
  id: '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54',
  name: 'Atendimento ao cliente',
  description: null,
  enabled: true,
  version: 0,
};

const disabledSector: SectorResponse = {
  id: '9e8f4a77-2b6d-4c5e-8fd7-8dbf6e4b3c76',
  name: 'Cobrança antiga',
  description: null,
  enabled: false,
  version: 0,
};

const employee: EmployeeResponse = {
  id: '8d7e3f66-1a5c-4b4d-8fc6-7cae5d3a2b65',
  name: 'Paulo Nunes',
  email: 'paulo@exemplo.com',
  roleId: role.id,
  roleName: 'Atendente',
  sectorId: sector.id,
  sectorName: 'Atendimento ao cliente',
  enabled: true,
  createdAt: new Date(2026, 8, 1, 9, 0).toISOString(),
  version: 0,
};

const REQUIRED = 'Preencha este campo.';

function renderDialog(overrides: Partial<EmployeeFormDialogProps> = {}) {
  const onOpenChange = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <EmployeeFormDialog
        open
        employee={null}
        roles={[role]}
        sectors={[sector, disabledSector]}
        onOpenChange={onOpenChange}
        {...overrides}
      />
    </QueryClientProvider>,
  );
  return { onOpenChange };
}

async function fillCreateForm(user: ReturnType<typeof userEvent.setup>, cpf: string) {
  await user.type(screen.getByLabelText('Nome'), 'Paulo Nunes');
  await user.type(screen.getByLabelText('CPF'), cpf);
  await user.type(screen.getByLabelText('Senha inicial'), 'senha-inicial-longa');
  await user.selectOptions(screen.getByLabelText('Cargo'), role.id);
}

beforeEach(() => {
  createEmployee.mockReset();
  updateEmployee.mockReset();
});

afterEach(cleanup);

describe('EmployeeFormDialog', () => {
  it('renders nothing while closed', () => {
    renderDialog({ open: false });

    expect(screen.queryByText('Novo funcionário')).toBeNull();
    expect(screen.queryByLabelText('Nome')).toBeNull();
  });

  it('creates with a CPF field and marks the required fields when submitted empty', async () => {
    const user = userEvent.setup();
    renderDialog();

    expect(screen.getByLabelText('CPF')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(screen.getByLabelText('Nome').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('CPF').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Cargo').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByText(REQUIRED)).toHaveLength(3);
    expect(createEmployee).not.toHaveBeenCalled();
  });

  it('sends the digits of the CPF and omits the empty optional fields', async () => {
    const user = userEvent.setup();
    createEmployee.mockResolvedValue(employee);
    const { onOpenChange } = renderDialog();
    await fillCreateForm(user, '123.456.789-09');

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(createEmployee.mock.calls[0]?.[0]).toStrictEqual({
      name: 'Paulo Nunes',
      cpf: '12345678909',
      password: 'senha-inicial-longa',
      roleId: role.id,
    });
  });

  it('requires an initial password of at least twelve characters', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();
    await user.type(screen.getByLabelText('Nome'), 'Paulo Nunes');
    await user.type(screen.getByLabelText('CPF'), '12345678909');
    await user.type(screen.getByLabelText('Senha inicial'), 'curta');
    await user.selectOptions(screen.getByLabelText('Cargo'), role.id);

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(screen.getByLabelText('Senha inicial').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Use pelo menos 12 caracteres.')).toBeTruthy();
    expect(createEmployee).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('shows the CPF error and sends nothing when the CPF has ten digits', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();
    await fillCreateForm(user, '1234567890');

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    const cpf = screen.getByLabelText('CPF');
    expect(cpf.getAttribute('aria-invalid')).toBe('true');
    expect(cpf.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Formato inválido.')).toBeTruthy();
    expect(createEmployee).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('loads the current values in edit mode, without a CPF field', () => {
    renderDialog({ employee });

    expect(screen.getByText('Editar funcionário')).toBeTruthy();
    expect(screen.queryByLabelText('CPF')).toBeNull();
    expect(screen.queryByLabelText('Senha inicial')).toBeNull();
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Paulo Nunes');
    expect((screen.getByLabelText('E-mail') as HTMLInputElement).value).toBe('paulo@exemplo.com');
    expect((screen.getByLabelText('Cargo') as HTMLSelectElement).value).toBe(role.id);
    expect((screen.getByLabelText('Setor') as HTMLSelectElement).value).toBe(sector.id);
    expect(
      screen.getByRole('checkbox', { name: 'Acesso ativo' }).getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('saves the edited employee with its id and the current values', async () => {
    const user = userEvent.setup();
    updateEmployee.mockResolvedValue(employee);
    const { onOpenChange } = renderDialog({ employee });

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(updateEmployee.mock.calls[0]?.[0]).toBe(employee.id);
    expect(updateEmployee.mock.calls[0]?.[1]).toStrictEqual({
      name: 'Paulo Nunes',
      email: 'paulo@exemplo.com',
      roleId: role.id,
      sectorId: sector.id,
      enabled: true,
      version: 0,
    });
  });

  it('sends null for a cleared e-mail and a cleared sector', async () => {
    const user = userEvent.setup();
    updateEmployee.mockResolvedValue(employee);
    renderDialog({ employee });

    await user.clear(screen.getByLabelText('E-mail'));
    await user.selectOptions(screen.getByLabelText('Setor'), '');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(updateEmployee).toHaveBeenCalled());
    expect(updateEmployee.mock.calls[0]?.[1]).toMatchObject({ email: null, sectorId: null });
  });

  it('sends enabled false after the access box is unchecked', async () => {
    const user = userEvent.setup();
    updateEmployee.mockResolvedValue({ ...employee, enabled: false });
    renderDialog({ employee });

    await user.click(screen.getByRole('checkbox', { name: 'Acesso ativo' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(updateEmployee).toHaveBeenCalled());
    expect(updateEmployee.mock.calls[0]?.[1]).toMatchObject({ enabled: false });
  });

  it('shows a field error from the API beside its field and keeps the dialog open', async () => {
    const user = userEvent.setup();
    createEmployee.mockRejectedValue(
      new ApiRequestError(
        409,
        { message: 'x', fieldErrors: { cpf: 'CPF já cadastrado.' }, code: 'INVALID_STATE' },
        'x',
      ),
    );
    const { onOpenChange } = renderDialog();
    await fillCreateForm(user, '12345678909');

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    const message = await screen.findByText('CPF já cadastrado.');
    expect(message.getAttribute('role')).toBe('alert');
    expect(screen.getByLabelText('CPF').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByLabelText('Nome')).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('shows a general API error in an alert and keeps the dialog open', async () => {
    const user = userEvent.setup();
    updateEmployee.mockRejectedValue(
      new ApiRequestError(409, { message: 'x', fieldErrors: {}, code: 'INVALID_STATE' }, 'x'),
    );
    const { onOpenChange } = renderDialog({ employee });

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(
      'Essa ação não é possível no estado atual. Atualize a página e tente de novo.',
    );
    expect(screen.getByLabelText('Nome')).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('closes without sending when "Cancelar" is clicked', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderDialog();
    await fillCreateForm(user, '12345678909');

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(onOpenChange).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(createEmployee).not.toHaveBeenCalled();
  });

  it('keeps the disabled sector of an employee in the list and hides disabled sectors on create', async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <QueryClientProvider client={new QueryClient()}>
        <EmployeeFormDialog
          open
          employee={{ ...employee, sectorId: disabledSector.id, sectorName: disabledSector.name }}
          roles={[role]}
          sectors={[sector, disabledSector]}
          onOpenChange={vi.fn()}
        />
      </QueryClientProvider>,
    );
    const editSectors = within(screen.getByLabelText('Setor')).getAllByRole('option');
    expect(editSectors.map((option) => option.textContent)).toContain(
      'Cobrança antiga (desativado)',
    );
    unmount();
    cleanup();

    renderDialog();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const createSectors = within(screen.getByLabelText('Setor')).getAllByRole('option');
    expect(createSectors.map((option) => option.textContent)).not.toContain(
      'Cobrança antiga (desativado)',
    );
  });
});
