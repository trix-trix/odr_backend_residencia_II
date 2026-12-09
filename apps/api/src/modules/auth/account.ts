import { AccessScope, type AccountResponse, Permission, RoleCode } from '@residencia/contracts';
import { z } from 'zod';

import type { Consumer, Employee, Role } from '../../db/schema';
import { CONSUMER_PERMISSIONS, fromMask } from '../permissions/permissions';

// What the session stores about whoever signed in. Never a password, hash, key or CPF. Parsed on
// every read, so a session written in an older shape counts as signed out instead of being
// trusted (unknown keys, such as the CPF older sessions held, are dropped). `companyId` ties it
// to the company it was issued for. The auth hook reloads the account from the database on every
// request (`currentAccount`); what is stored here only says who to reload.

const ConsumerAccount = z.object({
  kind: z.literal('CONSUMER'),
  id: z.uuid(),
  companyId: z.uuid(),
  name: z.string().nullable(),
  email: z.string().nullable(),
  anonymous: z.boolean(),
  // The consumer's `session_generation` at sign-in. Defaults for sessions written before it existed.
  sessionGeneration: z.number().int().min(0).default(0),
});

const StaffAccount = z.object({
  kind: z.literal('EMPLOYEE'),
  id: z.uuid(),
  companyId: z.uuid(),
  name: z.string(),
  roleId: z.uuid(),
  roleCode: RoleCode.nullable(),
  roleName: z.string(),
  scope: AccessScope,
  sectorId: z.uuid().nullable(),
  permissions: z.array(Permission),
  // The employee's `session_generation` at sign-in. Defaults for sessions written before it existed.
  sessionGeneration: z.number().int().min(0).default(0),
});

export const Account = z.discriminatedUnion('kind', [ConsumerAccount, StaffAccount]);
export type Account = z.infer<typeof Account>;

export function consumerAccount(consumer: Consumer): Account {
  const anonymous = consumer.email === null && consumer.cpf === null && consumer.name === null;
  return {
    kind: 'CONSUMER',
    id: consumer.id,
    companyId: consumer.companyId,
    name: consumer.name,
    email: anonymous ? null : consumer.email,
    anonymous,
    sessionGeneration: consumer.sessionGeneration,
  };
}

export const staffAccount = (employee: Employee, role: Role): Account => ({
  kind: 'EMPLOYEE',
  id: employee.id,
  companyId: employee.companyId,
  name: employee.name,
  roleId: role.id,
  roleCode: role.code,
  roleName: role.name,
  scope: role.scope,
  sectorId: employee.sectorId,
  permissions: fromMask(role.permissionMask),
  sessionGeneration: employee.sessionGeneration,
});

export const permissionsOf = (account: Account): readonly Permission[] =>
  account.kind === 'CONSUMER' ? CONSUMER_PERMISSIONS : account.permissions;

export const can = (account: Account, permission: Permission) =>
  permissionsOf(account).includes(permission);

export function toAccountResponse(account: Account): AccountResponse {
  if (account.kind === 'CONSUMER') {
    return {
      ...account,
      scope: 'SELF',
      sectorId: null,
      role: null,
      permissions: [...CONSUMER_PERMISSIONS],
    };
  }
  return {
    id: account.id,
    name: account.name,
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: account.scope,
    sectorId: account.sectorId,
    role: {
      id: account.roleId,
      code: account.roleCode,
      name: account.roleName,
      scope: account.scope,
      permissions: account.permissions,
    },
    permissions: account.permissions,
  };
}
