// Served today: GET /api/categories (enabled ones, any account); under /api/admin/categories the
// full list, create and update (INSTALLATION_CONFIGURE); and under /api/company/sectors the list
// (open to any staff account of the company, returning every sector) and create and update
// (SECTOR_MANAGE; a holder whose scope is not INSTALLATION edits only their own sector).
import { z } from 'zod';

import { RowVersion, changesSomething } from './common';
import { TicketPriority } from './enums';

export const CategoryResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  defaultSectorId: z.uuid().nullable(),
  defaultPriority: TicketPriority.nullable(),
  enabled: z.boolean(),
  version: RowVersion,
});
export type CategoryResponse = z.infer<typeof CategoryResponse>;

export const CategoryList = z.array(CategoryResponse);
export type CategoryList = z.infer<typeof CategoryList>;

export const CreateCategoryRequest = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(255).nullable().optional(),
  defaultSectorId: z.uuid().nullable().optional(),
  defaultPriority: TicketPriority.nullable().optional(),
});
export type CreateCategoryRequest = z.infer<typeof CreateCategoryRequest>;

/** A PATCH: every field is optional, and an empty body is rejected. */
export const UpdateCategoryRequest = CreateCategoryRequest.partial()
  .extend({ enabled: z.boolean().optional(), version: RowVersion.optional() })
  .refine(changesSomething, {
    message: 'Send at least one field to change.',
  });
export type UpdateCategoryRequest = z.infer<typeof UpdateCategoryRequest>;

export const SectorResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  enabled: z.boolean(),
  version: RowVersion,
});
export type SectorResponse = z.infer<typeof SectorResponse>;

export const SectorList = z.array(SectorResponse);
export type SectorList = z.infer<typeof SectorList>;

export const CreateSectorRequest = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(255).nullable().optional(),
});
export type CreateSectorRequest = z.infer<typeof CreateSectorRequest>;

/** A PATCH: every field is optional, and an empty body is rejected. */
export const UpdateSectorRequest = CreateSectorRequest.partial()
  .extend({ enabled: z.boolean().optional(), version: RowVersion.optional() })
  .refine(changesSomething, {
    message: 'Send at least one field to change.',
  });
export type UpdateSectorRequest = z.infer<typeof UpdateSectorRequest>;
