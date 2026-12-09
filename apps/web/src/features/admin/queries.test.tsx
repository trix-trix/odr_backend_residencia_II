// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { sessionQueryOptions } from '@/features/auth/queries';

import {
  createEmployee,
  listEmployees,
  listRoles,
  updateEmployee,
  updateRole,
  updateRolePermissions,
} from './api';
import {
  adminKeys,
  useCreateEmployee,
  useEmployees,
  useRoles,
  useUpdateEmployee,
  useUpdateRole,
  useUpdateRolePermissions,
} from './queries';

vi.mock('./api', () => ({
  createEmployee: vi.fn(),
  listEmployees: vi.fn(),
  listRoles: vi.fn(),
  updateEmployee: vi.fn(),
  updateRole: vi.fn(),
  updateRolePermissions: vi.fn(),
}));

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  vi.clearAllMocks();
});

afterEach(cleanup);

function invalidatedFilters(spy: { mock: { calls: unknown[][] } }) {
  return spy.mock.calls.map((call) => call[0]);
}

describe('admin queries', () => {
  it('useEmployees lists the employees with the filters it was given', async () => {
    vi.mocked(listEmployees).mockResolvedValue({
      items: [],
      page: 2,
      pageSize: 20,
      total: 0,
    } as never);

    const { result } = renderHook(() => useEmployees({ page: 2 }), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listEmployees).toHaveBeenCalledWith({ page: 2 });
  });

  it('useRoles lists the roles', async () => {
    vi.mocked(listRoles).mockResolvedValue([]);

    const { result } = renderHook(() => useRoles(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listRoles).toHaveBeenCalled();
  });

  it('useCreateEmployee posts the body and refreshes the employees', async () => {
    const body = { name: 'Ana', cpf: '12345678901', password: 'senha-inicial-longa', roleId: 'r1' };
    vi.mocked(createEmployee).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useCreateEmployee(), { wrapper });
    await result.current.mutateAsync(body);

    expect(vi.mocked(createEmployee).mock.calls[0]?.slice(0, 1)).toEqual([body]);
    expect(invalidatedFilters(invalidate)).toEqual(
      expect.arrayContaining([{ queryKey: adminKeys.employees }]),
    );
  });

  it('useUpdateEmployee patches the employee and refreshes the employees', async () => {
    const body = { enabled: false };
    vi.mocked(updateEmployee).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useUpdateEmployee(), { wrapper });
    await result.current.mutateAsync({ id: 'e1', body });

    expect(vi.mocked(updateEmployee).mock.calls[0]?.slice(0, 2)).toEqual(['e1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(
      expect.arrayContaining([{ queryKey: adminKeys.employees }]),
    );
  });

  it('useUpdateRole patches the role and refreshes the roles, employees and session', async () => {
    const body = { name: 'Atendente' };
    vi.mocked(updateRole).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useUpdateRole(), { wrapper });
    await result.current.mutateAsync({ id: 'r1', body });

    expect(vi.mocked(updateRole).mock.calls[0]?.slice(0, 2)).toEqual(['r1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(
      expect.arrayContaining([
        { queryKey: adminKeys.roles },
        { queryKey: adminKeys.employees },
        { queryKey: sessionQueryOptions.queryKey },
      ]),
    );
  });

  it('useUpdateRolePermissions replaces the permissions and refreshes the roles, employees and session', async () => {
    const body = { permissions: ['TICKET_RESPOND' as const] };
    vi.mocked(updateRolePermissions).mockResolvedValue({} as never);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useUpdateRolePermissions(), { wrapper });
    await result.current.mutateAsync({ id: 'r1', body });

    expect(vi.mocked(updateRolePermissions).mock.calls[0]?.slice(0, 2)).toEqual(['r1', body]);
    expect(invalidatedFilters(invalidate)).toEqual(
      expect.arrayContaining([
        { queryKey: adminKeys.roles },
        { queryKey: adminKeys.employees },
        { queryKey: sessionQueryOptions.queryKey },
      ]),
    );
  });
});
