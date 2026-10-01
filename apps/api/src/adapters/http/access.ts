import type { Permission } from '@residencia/contracts';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { type AccountPrincipal, permissionsOf } from '../security/principal';
import { currentPrincipal, hasValidCsrfToken } from '../security/session';

/**
 * Who may reach a route. Routes are authenticated unless they say otherwise,
 * and that includes paths no route matches, so nothing is public by omission.
 *
 * Rules name a permission, never a cargo: installation-defined roles have no
 * compile-time name.
 */
export type Access = 'public' | 'authenticated' | { readonly permission: Permission };

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }

  interface FastifyRequest {
    /** The signed-in account, or null for a visitor. */
    principal: AccountPrincipal | null;
  }
}

/** Not signed in, on a route that needs it. */
export class AuthenticationRequiredError extends Error {
  override readonly name = 'AuthenticationRequiredError';

  constructor() {
    super('Authentication required');
  }
}

/** Signed in, or a visitor, but refused: a missing permission or a bad CSRF token. */
export class AccessDeniedError extends Error {
  override readonly name = 'AccessDeniedError';

  constructor() {
    super('Access denied');
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Everything under here needs INSTALLATION_CONFIGURE, whatever the route itself
 * declares, so an admin route cannot be exposed by forgetting to say so.
 */
const ADMIN_PREFIX = '/api/admin/';

/**
 * Checks every request, in the order Spring Security did: the CSRF token on
 * any unsafe method first, including public ones such as login and
 * registration, then authentication, then permission.
 */
export function registerAccessControl(app: FastifyInstance): void {
  app.decorateRequest('principal', null);
  app.addHook('onRequest', async (request) => {
    request.principal = currentPrincipal(request);

    if (UNSAFE_METHODS.has(request.method) && !hasValidCsrfToken(request)) {
      throw new AccessDeniedError();
    }

    const access = request.routeOptions.config.access ?? 'authenticated';
    // The matched route's pattern, not the raw URL, which an encoded path
    // such as /api/%61dmin/ would slip past.
    const path = request.routeOptions.url ?? request.url;
    const permission = path.startsWith(ADMIN_PREFIX)
      ? 'INSTALLATION_CONFIGURE'
      : typeof access === 'object'
        ? access.permission
        : null;
    if (access === 'public' && permission === null) {
      return;
    }
    if (!request.principal) {
      throw new AuthenticationRequiredError();
    }
    if (permission !== null && !permissionsOf(request.principal).includes(permission)) {
      throw new AccessDeniedError();
    }
  });
}

/** The signed-in account on a route the access hook already required one for. */
export function principalOf(request: FastifyRequest): AccountPrincipal {
  if (!request.principal) {
    throw new AuthenticationRequiredError();
  }
  return request.principal;
}
