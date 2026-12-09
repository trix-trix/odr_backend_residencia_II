import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CreateEmployeeRequest,
  EmployeeListQuery,
  SetEmployeePasswordRequest,
  UpdateEmployeeRequest,
  UpdateRolePermissionsRequest,
  UpdateRoleRequest,
} from '@residencia/contracts';

import { sessionQueryOptions } from '@/features/auth/queries';

import {
  type AuditLogFilters,
  createEmployee,
  listAuditLogs,
  listEmployees,
  listRoles,
  setEmployeePassword,
  updateEmployee,
  updateRole,
  updateRolePermissions,
} from './api';

type EmployeeFilters = Partial<
  Pick<EmployeeListQuery, 'page' | 'pageSize' | 'roleId' | 'sectorId' | 'enabled' | 'q'>
>;

export const adminKeys = {
  employees: ['admin', 'employees'] as const,
  employeeList: (filters?: EmployeeFilters) =>
    ['admin', 'employees', 'list', filters ?? {}] as const,
  roles: ['admin', 'roles'] as const,
  auditList: (filters?: AuditLogFilters) => ['admin', 'audit', 'list', filters ?? {}] as const,
};

export function useEmployees(filters?: EmployeeFilters) {
  return useQuery({
    queryKey: adminKeys.employeeList(filters),
    queryFn: () => listEmployees(filters),
  });
}

export function useAuditLogs(filters: AuditLogFilters | undefined, enabled = true) {
  return useQuery({
    queryKey: adminKeys.auditList(filters),
    queryFn: () => listAuditLogs(filters),
    enabled,
  });
}

export function useRoles() {
  return useQuery({ queryKey: adminKeys.roles, queryFn: listRoles });
}

export function useCreateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateEmployeeRequest) => createEmployee(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.employees }),
  });
}

export function useUpdateEmployee() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateEmployeeRequest }) =>
      updateEmployee(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.employees }),
  });
}

export function useSetEmployeePassword() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: SetEmployeePasswordRequest }) =>
      setEmployeePassword(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.employees }),
  });
}

/**
 * A role change can alter what the signed-in account may do, so the session is refreshed
 * with it: the menu and the guards read their permissions from there.
 */
function useRefreshRoles() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminKeys.roles }),
      queryClient.invalidateQueries({ queryKey: adminKeys.employees }),
      queryClient.invalidateQueries({ queryKey: sessionQueryOptions.queryKey }),
    ]);
}

export function useUpdateRole() {
  const refresh = useRefreshRoles();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRoleRequest }) => updateRole(id, body),
    onSuccess: refresh,
  });
}

export function useUpdateRolePermissions() {
  const refresh = useRefreshRoles();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRolePermissionsRequest }) =>
      updateRolePermissions(id, body),
    onSuccess: refresh,
  });
}
