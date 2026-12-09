// Served today under /api/admin/ (INSTALLATION_CONFIGURE): employees (list, create, update) and
// roles (list, update, replace permissions). Roles cannot be created or deleted. Any change that
// would leave the company without an enabled holder of INSTALLATION_CONFIGURE is a 409.
import { z } from 'zod';

import { AccessScope, Permission } from './enums';
import { NewPassword, PageQuery, RowVersion, changesSomething, pageOf } from './common';
import { RoleSummary } from './auth';
import { isValidCpf } from './company';

/** A CPF as eleven digits, unformatted. Accepted when an employee is created, never returned. */
export const CPF_PATTERN = /^[0-9]{11}$/;

/** An employee as the admin surface shows it. The CPF is never returned. */
export const EmployeeResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string().nullable(),
  roleId: z.uuid(),
  roleName: z.string(),
  sectorId: z.uuid().nullable(),
  sectorName: z.string().nullable(),
  enabled: z.boolean(),
  createdAt: z.iso.datetime(),
  version: RowVersion,
});
export type EmployeeResponse = z.infer<typeof EmployeeResponse>;

export const EmployeeListQuery = PageQuery.extend({
  roleId: z.uuid().optional(),
  sectorId: z.uuid().optional(),
  enabled: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  q: z.string().trim().min(1).max(100).optional(),
});
export type EmployeeListQuery = z.infer<typeof EmployeeListQuery>;

export const EmployeePage = pageOf(EmployeeResponse);
export type EmployeePage = z.infer<typeof EmployeePage>;

/**
 * Provisions staff access. The administrator chooses the initial password and hands it over; the
 * employee signs in with their CPF and changes it.
 */
export const CreateEmployeeRequest = z.object({
  name: z.string().trim().min(1).max(120),
  // Check digits are verified: the CPF is what staff sign in with.
  cpf: z.string().regex(CPF_PATTERN).refine(isValidCpf, 'Not a valid CPF'),
  password: NewPassword,
  email: z.string().trim().max(254).pipe(z.email()).optional(),
  roleId: z.uuid(),
  sectorId: z.uuid().optional(),
});
export type CreateEmployeeRequest = z.infer<typeof CreateEmployeeRequest>;

export const UpdateEmployeeRequest = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: z.string().trim().max(254).pipe(z.email()).nullable().optional(),
    roleId: z.uuid().optional(),
    sectorId: z.uuid().nullable().optional(),
    enabled: z.boolean().optional(),
    version: RowVersion.optional(),
  })
  .refine(changesSomething, {
    message: 'Send at least one field to change.',
  });
export type UpdateEmployeeRequest = z.infer<typeof UpdateEmployeeRequest>;

/** An administrator replaces an employee's password; every session of that employee ends. */
export const SetEmployeePasswordRequest = z.object({
  password: NewPassword,
  version: RowVersion.optional(),
});
export type SetEmployeePasswordRequest = z.infer<typeof SetEmployeePasswordRequest>;

/** A role with its catalogue fields. A seeded role (`systemRole`) cannot be deleted. */
export const RoleDetail = RoleSummary.extend({
  description: z.string().nullable(),
  systemRole: z.boolean(),
  version: RowVersion,
});
export type RoleDetail = z.infer<typeof RoleDetail>;

export const RoleList = z.array(RoleDetail);
export type RoleList = z.infer<typeof RoleList>;

export const UpdateRoleRequest = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(255).nullable().optional(),
    scope: AccessScope.optional(),
    version: RowVersion.optional(),
  })
  .refine(changesSomething, {
    message: 'Send at least one field to change.',
  });
export type UpdateRoleRequest = z.infer<typeof UpdateRoleRequest>;

export const UpdateRolePermissionsRequest = z.object({
  permissions: z.array(Permission).max(100),
  version: RowVersion.optional(),
});
export type UpdateRolePermissionsRequest = z.infer<typeof UpdateRolePermissionsRequest>;
