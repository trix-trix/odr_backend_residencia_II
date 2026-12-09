import {
  AuditLogPage,
  EmployeePage,
  EmployeeResponse,
  RoleDetail,
  RoleList,
  type AuditLogQuery,
  type CreateEmployeeRequest,
  type EmployeeListQuery,
  type UpdateEmployeeRequest,
  type UpdateRolePermissionsRequest,
  type UpdateRoleRequest,
  type SetEmployeePasswordRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

// The contracts define the shapes but not the paths. These follow the REST pattern of the
// routes that exist and are an assumption until the API implements them. Everything sits
// under `/api/admin/`, which the API reserves for INSTALLATION_CONFIGURE.

type EmployeeFilters = Partial<
  Pick<EmployeeListQuery, 'page' | 'pageSize' | 'roleId' | 'sectorId' | 'enabled' | 'q'>
>;

export function listEmployees(filters: EmployeeFilters = {}): Promise<EmployeePage> {
  return apiRequest({
    path: '/api/admin/employees',
    query: {
      page: filters.page,
      pageSize: filters.pageSize,
      roleId: filters.roleId,
      sectorId: filters.sectorId,
      enabled: filters.enabled,
      q: filters.q,
    },
    schema: EmployeePage,
  });
}

/** The CPF travels in the body once and is never returned. */
export function createEmployee(body: CreateEmployeeRequest): Promise<EmployeeResponse> {
  return apiRequest({
    path: '/api/admin/employees',
    method: 'POST',
    body,
    schema: EmployeeResponse,
  });
}

export function updateEmployee(id: string, body: UpdateEmployeeRequest): Promise<EmployeeResponse> {
  return apiRequest({
    path: `/api/admin/employees/${encodeURIComponent(id)}`,
    method: 'PATCH',
    body,
    schema: EmployeeResponse,
  });
}

/** Replaces the employee's password; every session the employee holds ends. */
export function setEmployeePassword(
  id: string,
  body: SetEmployeePasswordRequest,
): Promise<EmployeeResponse> {
  return apiRequest({
    path: `/api/admin/employees/${encodeURIComponent(id)}/password`,
    method: 'PUT',
    body,
    schema: EmployeeResponse,
  });
}

export function listRoles(): Promise<RoleList> {
  return apiRequest({ path: '/api/admin/roles', schema: RoleList });
}

export function updateRole(id: string, body: UpdateRoleRequest): Promise<RoleDetail> {
  return apiRequest({
    path: `/api/admin/roles/${encodeURIComponent(id)}`,
    method: 'PATCH',
    body,
    schema: RoleDetail,
  });
}

/** Replaces the whole set of permissions the role holds. */
export function updateRolePermissions(
  id: string,
  body: UpdateRolePermissionsRequest,
): Promise<RoleDetail> {
  return apiRequest({
    path: `/api/admin/roles/${encodeURIComponent(id)}/permissions`,
    method: 'PUT',
    body,
    schema: RoleDetail,
  });
}

export type AuditLogFilters = Partial<
  Pick<AuditLogQuery, 'page' | 'pageSize' | 'from' | 'to' | 'action' | 'employeeId'>
>;

/** The company's append-only audit trail, newest first. */
export function listAuditLogs(filters: AuditLogFilters = {}): Promise<AuditLogPage> {
  return apiRequest({
    path: '/api/admin/audit',
    query: {
      page: filters.page,
      pageSize: filters.pageSize,
      from: filters.from,
      to: filters.to,
      action: filters.action,
      employeeId: filters.employeeId,
    },
    schema: AuditLogPage,
  });
}
