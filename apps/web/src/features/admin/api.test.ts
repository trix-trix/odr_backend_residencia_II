import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AuditLogPage,
  EmployeePage,
  EmployeeResponse,
  RoleDetail,
  RoleList,
  type CreateEmployeeRequest,
  type UpdateEmployeeRequest,
  type UpdateRolePermissionsRequest,
  type UpdateRoleRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

import {
  createEmployee,
  listAuditLogs,
  listEmployees,
  listRoles,
  updateEmployee,
  updateRole,
  updateRolePermissions,
} from './api';

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

const EMPLOYEE_ID = 'e1';
const ROLE_ID = 'r1';

/** The options the last call to `apiRequest` received. */
function sentOptions() {
  return apiRequestMock.mock.calls[0]?.[0] as {
    path: string;
    method?: string;
    query?: Record<string, unknown>;
    body?: unknown;
    schema?: unknown;
  };
}

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('admin api', () => {
  it('listEmployees reads the employee page without filters by default', async () => {
    await listEmployees();

    const options = sentOptions();
    expect(options.path).toBe('/api/admin/employees');
    expect(options.method).toBeUndefined();
    expect(options.query).toStrictEqual({
      page: undefined,
      pageSize: undefined,
      roleId: undefined,
      sectorId: undefined,
      enabled: undefined,
      q: undefined,
    });
    expect(options.schema).toBe(EmployeePage);
  });

  it('listEmployees forwards the filters the caller set', async () => {
    await listEmployees({ page: 2, enabled: true, q: 'ana' });

    const options = sentOptions();
    expect(options.path).toBe('/api/admin/employees');
    expect(options.query).toStrictEqual({
      page: 2,
      pageSize: undefined,
      roleId: undefined,
      sectorId: undefined,
      enabled: true,
      q: 'ana',
    });
  });

  it('createEmployee posts the body to the employee collection', async () => {
    const body: CreateEmployeeRequest = {
      name: 'Ana',
      cpf: '12345678901',
      password: 'senha-inicial-longa',
      roleId: ROLE_ID,
    };

    await createEmployee(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/employees',
        method: 'POST',
        body,
        schema: EmployeeResponse,
      }),
    );
  });

  it('updateEmployee patches the body onto the employee', async () => {
    const body: UpdateEmployeeRequest = { enabled: false };

    await updateEmployee(EMPLOYEE_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/employees/e1',
        method: 'PATCH',
        body,
        schema: EmployeeResponse,
      }),
    );
  });

  it('updateEmployee encodes the id in the path', async () => {
    await updateEmployee('a/b c', { enabled: true });

    expect(sentOptions().path).toBe('/api/admin/employees/a%2Fb%20c');
  });

  it('listRoles reads the role list', async () => {
    await listRoles();

    const options = sentOptions();
    expect(options.path).toBe('/api/admin/roles');
    expect(options.method).toBeUndefined();
    expect(options.schema).toBe(RoleList);
  });

  it('updateRole patches the role fields', async () => {
    const body: UpdateRoleRequest = { name: 'Atendente', scope: 'SECTOR' };

    await updateRole(ROLE_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/roles/r1',
        method: 'PATCH',
        body,
        schema: RoleDetail,
      }),
    );
  });

  it('updateRolePermissions puts the whole permission set on the role', async () => {
    const body: UpdateRolePermissionsRequest = { permissions: ['TICKET_RESPOND'] };

    await updateRolePermissions(ROLE_ID, body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/roles/r1/permissions',
        method: 'PUT',
        body,
        schema: RoleDetail,
      }),
    );
  });

  it('listAuditLogs reads the audit trail with the filters the caller set', async () => {
    await listAuditLogs({
      page: 2,
      action: 'ROLE_UPDATED',
      from: '2026-01-01T00:00:00.000Z',
    });

    const options = sentOptions();
    expect(options.path).toBe('/api/admin/audit');
    expect(options.method).toBeUndefined();
    expect(options.query).toStrictEqual({
      page: 2,
      pageSize: undefined,
      from: '2026-01-01T00:00:00.000Z',
      to: undefined,
      action: 'ROLE_UPDATED',
      employeeId: undefined,
    });
    expect(options.schema).toBe(AuditLogPage);
  });
});
