import type { Permission } from '@residencia/contracts';
import { redirect } from '@tanstack/react-router';

import { sessionQueryOptions } from '@/features/auth/queries';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';

import type { RouterContext } from './context';

interface GuardArgs {
  context: RouterContext;
}

/** For pages a signed-in visitor has no use for, such as the login form. */
export async function requireGuest({ context }: GuardArgs): Promise<void> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (session.authenticated) {
    throw redirect({ to: '/' });
  }
}

/** For pages that need any signed-in account, anonymous consumers included. */
export async function requireAuth({ context }: GuardArgs): Promise<void> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (!session.authenticated) {
    throw redirect({ to: '/entrar' });
  }
}

/** For pages open to anyone who holds at least one of the capabilities. */
export function requireAnyPermission(permissions: readonly Permission[]) {
  return async ({ context }: GuardArgs): Promise<void> => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
    if (!session.authenticated) {
      throw redirect({ to: '/entrar' });
    }
    if (!hasAnyPermission(session.account, permissions)) {
      throw redirect({ to: '/' });
    }
  };
}

/**
 * For pages that need a capability. Checks the permission, never the role,
 * because an installation can define roles of its own.
 */
export function requirePermission(permission: Permission) {
  return async ({ context }: GuardArgs): Promise<void> => {
    const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
    if (!session.authenticated) {
      throw redirect({ to: '/entrar' });
    }
    if (!hasPermission(session.account, permission)) {
      throw redirect({ to: '/' });
    }
  };
}

/** For pages every employee uses, whatever the role; consumers have no use for them. */
export async function requireEmployee({ context }: GuardArgs): Promise<void> {
  const session = await context.queryClient.ensureQueryData(sessionQueryOptions);
  if (!session.authenticated) {
    throw redirect({ to: '/entrar' });
  }
  if (session.account?.kind !== 'EMPLOYEE') {
    throw redirect({ to: '/' });
  }
}
