import {
  AssigneeList as AssigneeListSchema,
  CategoryList as CategoryListSchema,
  CategoryResponse as CategoryResponseSchema,
  SectorList as SectorListSchema,
  SectorResponse as SectorResponseSchema,
  type AssigneeList,
  type CategoryList,
  type CategoryResponse,
  type CreateCategoryRequest,
  type CreateSectorRequest,
  type SectorList,
  type SectorResponse,
  type UpdateCategoryRequest,
  type UpdateSectorRequest,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

/** Only the categories enabled for registering a case. */
export function listCategories(): Promise<CategoryList> {
  return apiRequest({ path: '/api/categories', schema: CategoryListSchema });
}

/** Every category, enabled or not, for administration. */
export function listAllCategories(): Promise<CategoryList> {
  return apiRequest({ path: '/api/admin/categories', schema: CategoryListSchema });
}

export function createCategory(body: CreateCategoryRequest): Promise<CategoryResponse> {
  return apiRequest({
    path: '/api/admin/categories',
    method: 'POST',
    body,
    schema: CategoryResponseSchema,
  });
}

export function updateCategory(id: string, body: UpdateCategoryRequest): Promise<CategoryResponse> {
  return apiRequest({
    path: `/api/admin/categories/${encodeURIComponent(id)}`,
    method: 'PATCH',
    body,
    schema: CategoryResponseSchema,
  });
}

export function listSectors(): Promise<SectorList> {
  return apiRequest({ path: '/api/company/sectors', schema: SectorListSchema });
}

export function listAssignees(): Promise<AssigneeList> {
  return apiRequest({ path: '/api/company/assignees', schema: AssigneeListSchema });
}

export function createSector(body: CreateSectorRequest): Promise<SectorResponse> {
  return apiRequest({
    path: '/api/company/sectors',
    method: 'POST',
    body,
    schema: SectorResponseSchema,
  });
}

export function updateSector(id: string, body: UpdateSectorRequest): Promise<SectorResponse> {
  return apiRequest({
    path: `/api/company/sectors/${encodeURIComponent(id)}`,
    method: 'PATCH',
    body,
    schema: SectorResponseSchema,
  });
}
