// Decide what to show from permissions only, never from role.code or role.name: installations define their own cargos.
import type { AccountResponse, Permission } from '@residencia/contracts';

export type MaybeAccount = Pick<AccountResponse, 'permissions'> | null | undefined;

export function hasPermission(account: MaybeAccount, permission: Permission): boolean {
  return account != null && account.permissions.includes(permission);
}

export function hasAnyPermission(
  account: MaybeAccount,
  permissions: readonly Permission[],
): boolean {
  return (
    account != null && permissions.some((permission) => account.permissions.includes(permission))
  );
}

/** With no account nothing is authorised, even for an empty list. */
export function hasAllPermissions(
  account: MaybeAccount,
  permissions: readonly Permission[],
): boolean {
  return (
    account != null && permissions.every((permission) => account.permissions.includes(permission))
  );
}

export function isStaff(account: Pick<AccountResponse, 'kind'> | null | undefined): boolean {
  return account?.kind === 'EMPLOYEE';
}

export function isAnonymousConsumer(
  account: Pick<AccountResponse, 'kind' | 'anonymous'> | null | undefined,
): boolean {
  return account?.kind === 'CONSUMER' && account.anonymous;
}

export function isIdentifiedConsumer(
  account: Pick<AccountResponse, 'kind' | 'anonymous'> | null | undefined,
): boolean {
  return account?.kind === 'CONSUMER' && !account.anonymous;
}
