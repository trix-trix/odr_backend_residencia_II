import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type {
  CreateCategoryRequest,
  CreateSectorRequest,
  UpdateCategoryRequest,
  UpdateSectorRequest,
} from '@residencia/contracts';

import {
  createCategory,
  createSector,
  listAllCategories,
  listAssignees,
  listCategories,
  listSectors,
  updateCategory,
  updateSector,
} from './api';

export const catalogKeys = {
  categories: ['catalog', 'categories'] as const,
  allCategories: ['catalog', 'categories', 'all'] as const,
  sectors: ['catalog', 'sectors'] as const,
  assignees: ['catalog', 'assignees'] as const,
};

export const categoriesQueryOptions = queryOptions({
  queryKey: catalogKeys.categories,
  queryFn: listCategories,
  staleTime: 5 * 60_000,
});

export function useCategories() {
  return useQuery(categoriesQueryOptions);
}

export function useAllCategories() {
  return useQuery({ queryKey: catalogKeys.allCategories, queryFn: listAllCategories });
}

export function useSectors(enabled = true) {
  return useQuery({ queryKey: catalogKeys.sectors, queryFn: listSectors, enabled });
}

export function useAssignees(enabled = true) {
  return useQuery({ queryKey: catalogKeys.assignees, queryFn: listAssignees, enabled });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCategoryRequest) => createCategory(body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogKeys.categories }),
        queryClient.invalidateQueries({ queryKey: catalogKeys.allCategories }),
      ]),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateCategoryRequest }) =>
      updateCategory(id, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: catalogKeys.categories }),
        queryClient.invalidateQueries({ queryKey: catalogKeys.allCategories }),
      ]),
  });
}

export function useCreateSector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSectorRequest) => createSector(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.sectors }),
  });
}

export function useUpdateSector() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateSectorRequest }) => updateSector(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.sectors }),
  });
}
