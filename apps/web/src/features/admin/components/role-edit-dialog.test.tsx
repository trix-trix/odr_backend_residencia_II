// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RoleDetail } from '@residencia/contracts';

import { updateRole, updateRolePermissions } from '@/features/admin/api';
import { groupedPermissions, permissionLabel } from '@/features/admin/permission-groups';
import { ApiRequestError } from '@/lib/api/client';

import { RoleEditDialog } from './role-edit-dialog';

vi.mock('@/features/admin/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/admin/api')>()),
  updateRole: vi.fn(),
  updateRolePermissions: vi.fn(),
}));

const mediador: RoleDetail = {
  id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
  code: 'MEDIATOR',
  name: 'Mediador',
  scope: 'SECTOR',
  permissions: ['MEDIATION_CONDUCT', 'TICKET_RESPOND'],
  description: 'Conduz as mediações',
  systemRole: true,
  version: 0,
};

const atendente: RoleDetail = {
  id: '9e8f4a77-2b6d-4c5e-8da7-8dbf6e4b3c76',
  code: null,
  name: 'Atendente',
  scope: 'SELF',
  permissions: ['TICKET_RESPOND'],
  description: null,
  systemRole: false,
  version: 0,
};

function renderDialog(role: RoleDetail | null, onClose = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RoleEditDialog role={role} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

function checkbox(label: string): HTMLElement {
  return screen.getByRole('checkbox', { name: label });
}

function isChecked(label: string): boolean {
  return checkbox(label).getAttribute('aria-checked') === 'true';
}

beforeEach(() => {
  vi.mocked(updateRole).mockReset();
  vi.mocked(updateRolePermissions).mockReset();
  vi.mocked(updateRole).mockResolvedValue(mediador);
  vi.mocked(updateRolePermissions).mockResolvedValue(mediador);
});

afterEach(cleanup);

describe('RoleEditDialog', () => {
  it('renders nothing while there is no role', () => {
    renderDialog(null);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('Editar cargo')).toBeNull();
  });

  it('shows the current values and the permissions the role holds', async () => {
    renderDialog(mediador);

    expect(await screen.findByRole('dialog', { name: 'Editar cargo' })).toBeTruthy();
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Mediador');
    expect((screen.getByLabelText(/Descrição/) as HTMLTextAreaElement).value).toBe(
      'Conduz as mediações',
    );
    expect((screen.getByLabelText('Alcance') as HTMLSelectElement).value).toBe('SECTOR');

    expect(isChecked('Conduzir mediações')).toBe(true);
    expect(isChecked('Atender chamados')).toBe(true);
    expect(isChecked('Encerrar chamados')).toBe(false);
  });

  it('has one checkbox per permission, each labelled', () => {
    renderDialog(mediador);

    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(groupedPermissions.length);
    for (const permission of groupedPermissions) {
      expect(checkbox(permissionLabel(permission))).toBeTruthy();
    }
  });

  it('sends only the role fields when only the name changes', async () => {
    const { onClose } = renderDialog(mediador);
    const nome = screen.getByLabelText('Nome');

    await userEvent.clear(nome);
    await userEvent.type(nome, 'Mediador sênior');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(updateRole).toHaveBeenCalledWith(mediador.id, {
      name: 'Mediador sênior',
      description: 'Conduz as mediações',
      scope: 'SECTOR',
      version: 0,
    });
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('sends only the permissions when only a box changes', async () => {
    const { onClose } = renderDialog(mediador);

    await userEvent.click(checkbox('Encerrar chamados'));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(updateRolePermissions).toHaveBeenCalledWith(mediador.id, {
      permissions: expect.arrayContaining(['MEDIATION_CONDUCT', 'TICKET_RESPOND', 'TICKET_CLOSE']),
      version: 0,
    });
    expect(vi.mocked(updateRolePermissions).mock.calls[0]?.[1].permissions).toHaveLength(3);
    expect(updateRole).not.toHaveBeenCalled();
  });

  it('saves the role first and then the permissions when both change', async () => {
    vi.mocked(updateRole).mockResolvedValue({ ...mediador, version: 1 });
    const { onClose } = renderDialog(mediador);
    const nome = screen.getByLabelText('Nome');

    await userEvent.clear(nome);
    await userEvent.type(nome, 'Mediação');
    await userEvent.click(checkbox('Encerrar chamados'));
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(updateRole).toHaveBeenCalledTimes(1);
    expect(updateRolePermissions).toHaveBeenCalledTimes(1);
    const roleCall = vi.mocked(updateRole).mock.invocationCallOrder[0] ?? 0;
    const permissionsCall = vi.mocked(updateRolePermissions).mock.invocationCallOrder[0] ?? 0;
    expect(roleCall).toBeLessThan(permissionsCall);
    // The second call expects the version the first one produced, not the one first read.
    expect(vi.mocked(updateRole).mock.calls[0]?.[1]).toMatchObject({ version: 0 });
    expect(vi.mocked(updateRolePermissions).mock.calls[0]?.[1]).toMatchObject({ version: 1 });
  });

  it('closes without sending anything when nothing changed', async () => {
    const { onClose } = renderDialog(mediador);

    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(updateRole).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('asks for the name and sends nothing when it is empty', async () => {
    renderDialog(mediador);
    const nome = screen.getByLabelText('Nome');

    await userEvent.clear(nome);
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toBe('Preencha este campo.');
    expect(nome.getAttribute('aria-invalid')).toBe('true');
    expect(updateRole).not.toHaveBeenCalled();
    expect(updateRolePermissions).not.toHaveBeenCalled();
  });

  it('shows the API error in the dialog and keeps it open', async () => {
    vi.mocked(updateRole).mockRejectedValue(new ApiRequestError(403, null, 'proibido'));
    const { onClose } = renderDialog(mediador);

    await userEvent.clear(screen.getByLabelText('Nome'));
    await userEvent.type(screen.getByLabelText('Nome'), 'Outro');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Você não tem permissão para fazer isso.');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('notes that a system role can be renamed but not deleted', async () => {
    renderDialog(mediador);
    expect(
      await screen.findByText(
        'Cargo do sistema: o nome pode mudar, mas ele não pode ser excluído.',
      ),
    ).toBeTruthy();
    cleanup();

    renderDialog(atendente);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(
      screen.queryByText('Cargo do sistema: o nome pode mudar, mas ele não pode ser excluído.'),
    ).toBeNull();
  });
});
