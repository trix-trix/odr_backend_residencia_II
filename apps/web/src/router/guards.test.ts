import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

import { authKeys } from '@/features/auth/queries';

import type { RouterContext } from './context';
import {
  requireAnyPermission,
  requireAuth,
  requireEmployee,
  requireGuest,
  requirePermission,
} from './guards';

const visitor: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const ana: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana',
  email: 'ana@exemplo.com',
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'SECTOR',
  role: null,
  permissions: ['TICKET_VIEW_ALL'],
};

const signedIn: AuthSessionResponse = {
  authenticated: true,
  account: ana,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

/**
 * `ensureQueryData` returns the cached session without calling the network
 * while it is fresh (`staleTime` 60 s), so no fetch is needed.
 */
function contextWith(session: AuthSessionResponse): RouterContext {
  const queryClient = new QueryClient();
  queryClient.setQueryData(authKeys.session, session);
  return { queryClient };
}

describe('requireGuest', () => {
  it('lets a visitor through', async () => {
    await expect(requireGuest({ context: contextWith(visitor) })).resolves.toBeUndefined();
  });

  it('redirects a signed-in account to the home page', async () => {
    await expect(requireGuest({ context: contextWith(signedIn) })).rejects.toMatchObject({
      options: { to: '/' },
    });
  });
});

describe('requireAuth', () => {
  it('lets a signed-in account through', async () => {
    await expect(requireAuth({ context: contextWith(signedIn) })).resolves.toBeUndefined();
  });

  it('redirects a visitor to the login page', async () => {
    await expect(requireAuth({ context: contextWith(visitor) })).rejects.toMatchObject({
      options: { to: '/entrar' },
    });
  });
});

describe('requirePermission', () => {
  const guard = requirePermission('TICKET_VIEW_ALL');

  it('lets an account holding the permission through', async () => {
    await expect(guard({ context: contextWith(signedIn) })).resolves.toBeUndefined();
  });

  it('redirects an account without the permission to the home page', async () => {
    const withoutPermission: AuthSessionResponse = {
      authenticated: true,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
      account: { ...ana, permissions: [] },
    };
    await expect(guard({ context: contextWith(withoutPermission) })).rejects.toMatchObject({
      options: { to: '/' },
    });
  });

  it('redirects a visitor to the login page', async () => {
    await expect(guard({ context: contextWith(visitor) })).rejects.toMatchObject({
      options: { to: '/entrar' },
    });
  });

  it('authorises by permission whatever the role code is', async () => {
    const customRole: AuthSessionResponse = {
      authenticated: true,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
      account: {
        ...ana,
        role: {
          id: '0b7e4d2a-8c1f-4a6e-9d3b-5e2f1a7c9b40',
          code: null,
          name: 'Coordenação de atendimento',
          scope: 'SECTOR',
          permissions: ['TICKET_VIEW_ALL'],
        },
      },
    };
    await expect(guard({ context: contextWith(customRole) })).resolves.toBeUndefined();
  });
});

describe('requireAnyPermission', () => {
  it('redirects a visitor to the login page', async () => {
    const guard = requireAnyPermission(['TICKET_VIEW_ALL', 'TICKET_ASSIGN']);
    await expect(guard({ context: contextWith(visitor) })).rejects.toMatchObject({
      options: { to: '/entrar' },
    });
  });

  it('redirects an account holding none of the permissions to the home page', async () => {
    const guard = requireAnyPermission(['TICKET_ASSIGN', 'TICKET_CLOSE']);
    await expect(guard({ context: contextWith(signedIn) })).rejects.toMatchObject({
      options: { to: '/' },
    });
  });

  it('lets an account holding the first permission through', async () => {
    const guard = requireAnyPermission(['TICKET_VIEW_ALL', 'TICKET_ASSIGN']);
    await expect(guard({ context: contextWith(signedIn) })).resolves.toBeUndefined();
  });

  it('lets an account holding only the second permission through', async () => {
    const guard = requireAnyPermission(['TICKET_ASSIGN', 'TICKET_VIEW_ALL']);
    await expect(guard({ context: contextWith(signedIn) })).resolves.toBeUndefined();
  });

  it('redirects to the home page when the list is empty', async () => {
    const guard = requireAnyPermission([]);
    await expect(guard({ context: contextWith(signedIn) })).rejects.toMatchObject({
      options: { to: '/' },
    });
  });
});

describe('requireEmployee', () => {
  const consumer: AuthSessionResponse = {
    ...signedIn,
    account: { ...ana, kind: 'CONSUMER', scope: 'SELF', permissions: [] },
  };

  it('lets any employee through, whatever the permissions', async () => {
    const bare = { ...signedIn, account: { ...ana, permissions: [] } };
    await expect(requireEmployee({ context: contextWith(bare) })).resolves.toBeUndefined();
  });

  it('sends a consumer to the home page', async () => {
    await expect(requireEmployee({ context: contextWith(consumer) })).rejects.toMatchObject({
      options: { to: '/' },
    });
  });

  it('sends a visitor to sign in', async () => {
    await expect(requireEmployee({ context: contextWith(visitor) })).rejects.toMatchObject({
      options: { to: '/entrar' },
    });
  });
});
