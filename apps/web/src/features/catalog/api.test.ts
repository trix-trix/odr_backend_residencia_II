import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AssigneeList,
  CategoryList,
  CategoryResponse,
  SectorList,
  SectorResponse,
} from '@residencia/contracts';

import { apiRequest } from '@/lib/api/client';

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

vi.mock('@/lib/api/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api/client')>();
  return { ...original, apiRequest: vi.fn() };
});

const apiRequestMock = vi.mocked(apiRequest);

beforeEach(() => {
  apiRequestMock.mockReset();
});

describe('catalog api', () => {
  it('listCategories reads the enabled categories', async () => {
    await listCategories();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/categories', schema: CategoryList }),
    );
  });

  it('listAllCategories reads every category for administration', async () => {
    await listAllCategories();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/admin/categories', schema: CategoryList }),
    );
  });

  it('createCategory posts the body to the admin route', async () => {
    const body = { name: 'Cobrança indevida' };

    await createCategory(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/categories',
        method: 'POST',
        body,
        schema: CategoryResponse,
      }),
    );
  });

  it('updateCategory patches an encoded id', async () => {
    const body = { enabled: false };

    await updateCategory('a b', body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/admin/categories/a%20b',
        method: 'PATCH',
        body,
        schema: CategoryResponse,
      }),
    );
  });

  it('listSectors reads the company sectors', async () => {
    await listSectors();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/company/sectors', schema: SectorList }),
    );
  });

  it('listAssignees reads eligible assignees under the company', async () => {
    await listAssignees();

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ path: '/api/company/assignees', schema: AssigneeList }),
    );
  });

  it('createSector posts the body to the company route', async () => {
    const body = { name: 'Ouvidoria' };

    await createSector(body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/company/sectors',
        method: 'POST',
        body,
        schema: SectorResponse,
      }),
    );
  });

  it('updateSector patches an encoded id', async () => {
    const body = { name: 'Atendimento' };

    await updateSector('a b', body);

    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        path: '/api/company/sectors/a%20b',
        method: 'PATCH',
        body,
        schema: SectorResponse,
      }),
    );
  });
});
