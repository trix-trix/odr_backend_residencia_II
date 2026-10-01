import { AccessScope, type AccountResponse, Permission, RoleCode } from '@residencia/contracts';
import { z } from 'zod';

import type { Actor } from '../../core/domain/actor';
import { CONSUMER_PERMISSIONS, isAnonymous } from '../../core/domain/consumer';
import { rolePermissions } from '../../core/domain/role';
import type { Consumer, Employee, Role } from '../../db/schema';

/**
 * An authenticated consumer, identified or anonymous. Their permissions are
 * not stored here: they are fixed in code, so no edit anywhere can widen them.
 */
export const ConsumerPrincipal = z.object({
  kind: z.literal('CONSUMER'),
  id: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  anonymous: z.boolean(),
});
export type ConsumerPrincipal = z.infer<typeof ConsumerPrincipal>;

/**
 * An authenticated staff member. The role and its permissions are a snapshot
 * taken at login, so editing a role does not reach anyone already signed in
 * until their session ends; account management must add revocation.
 */
export const EmployeePrincipal = z.object({
  kind: z.literal('EMPLOYEE'),
  id: z.uuid(),
  name: z.string(),
  cpf: z.string(),
  roleId: z.uuid(),
  roleCode: RoleCode.nullable(),
  roleName: z.string(),
  scope: AccessScope,
  sectorId: z.uuid().nullable(),
  permissions: z.array(Permission),
});
export type EmployeePrincipal = z.infer<typeof EmployeePrincipal>;

/**
 * What an authenticated caller is, as kept in their Redis session. It never
 * carries a password, hash or key. It is checked whenever it is read back, so
 * a session written by an older build with a different shape is treated as
 * signed out rather than trusted.
 */
export const AccountPrincipal = z.discriminatedUnion('kind', [
  ConsumerPrincipal,
  EmployeePrincipal,
]);
export type AccountPrincipal = z.infer<typeof AccountPrincipal>;

export function consumerPrincipal(consumer: Consumer): ConsumerPrincipal {
  const anonymous = isAnonymous(consumer);
  return {
    kind: 'CONSUMER',
    id: consumer.id,
    name: consumer.name,
    email: anonymous ? null : consumer.email,
    anonymous,
  };
}

export function employeePrincipal(employee: Employee, role: Role): EmployeePrincipal {
  return {
    kind: 'EMPLOYEE',
    id: employee.id,
    name: employee.name,
    cpf: employee.cpf,
    roleId: role.id,
    roleCode: role.code,
    roleName: role.name,
    scope: role.scope,
    sectorId: employee.sectorId,
    permissions: rolePermissions(role),
  };
}

export function permissionsOf(principal: AccountPrincipal): readonly Permission[] {
  return principal.kind === 'CONSUMER' ? CONSUMER_PERMISSIONS : principal.permissions;
}

/** This caller as services see it, free of how they signed in. */
export function toActor(principal: AccountPrincipal): Actor {
  const permissions = new Set(permissionsOf(principal));
  return principal.kind === 'CONSUMER'
    ? { kind: 'CONSUMER', id: principal.id, scope: 'SELF', permissions, sectorId: null }
    : {
        kind: 'EMPLOYEE',
        id: principal.id,
        scope: principal.scope,
        permissions,
        sectorId: principal.sectorId,
      };
}

export function toAccountResponse(principal: AccountPrincipal): AccountResponse {
  if (principal.kind === 'CONSUMER') {
    return {
      id: principal.id,
      name: principal.name,
      email: principal.email,
      kind: 'CONSUMER',
      anonymous: principal.anonymous,
      scope: 'SELF',
      role: null,
      permissions: [...CONSUMER_PERMISSIONS],
    };
  }
  return {
    id: principal.id,
    name: principal.name,
    // Informational on the row, never a credential, and not part of the account.
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: principal.scope,
    role: {
      id: principal.roleId,
      code: principal.roleCode,
      name: principal.roleName,
      scope: principal.scope,
      permissions: principal.permissions,
    },
    permissions: principal.permissions,
  };
}
