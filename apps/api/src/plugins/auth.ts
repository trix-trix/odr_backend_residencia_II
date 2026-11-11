import { httpErrors } from '@fastify/sensible';
import type { Permission } from '@residencia/contracts';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';

import { Account, can } from '../modules/auth/account';
import { currentAccount } from '../modules/auth/current-account';
import { endSession, hasValidCsrfToken } from './session';

/**
 * Who may reach a route. Unset means signed in, including for paths no route
 * matches, so nothing is public by omission. Rules name permissions, never
 * role codes: installation-defined roles have none.
 *
 * `signed-url` is for storage URLs a client got from the API: the signature in
 * the URL is the authorization, so neither a session nor a CSRF token applies.
 */
export type Access = 'public' | 'signed-url' | 'authenticated' | { permission: Permission };

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    account: Account | null;
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export default fp(
  async (app) => {
    app.decorateRequest('account', null);

    // The company is resolved before this hook runs. Then CSRF, then authentication (the account
    // is read from the database), then permission.
    app.addHook('onRequest', async (request) => {
      const access = request.routeOptions.config.access ?? 'authenticated';
      if (access === 'signed-url') {
        return;
      }
      if (UNSAFE_METHODS.has(request.method) && !hasValidCsrfToken(request)) {
        throw httpErrors.forbidden('Access denied');
      }
      // A session belongs to one company. Presented under another company's header, or on a
      // route that names no company, it counts as no session at all.
      const stored = Account.safeParse(request.session.account);
      request.account = null;
      if (stored.success && stored.data.companyId === request.company?.id) {
        // Who the session names is looked up afresh, never trusted from the session: an account
        // disabled or demoted since login must not keep what it had. One that no longer may act
        // ends its session.
        request.account = await currentAccount(app.db, stored.data);
        if (request.account) {
          request.session.account = request.account;
        } else {
          await endSession(request);
        }
      }
      // The route pattern, not the raw URL, which an encoded path could disguise.
      const isAdmin = (request.routeOptions.url ?? request.url).startsWith('/api/admin/');
      const permission = isAdmin
        ? 'INSTALLATION_CONFIGURE'
        : typeof access === 'object'
          ? access.permission
          : null;
      if (access === 'public' && permission === null) {
        return;
      }
      if (!request.account) {
        throw httpErrors.unauthorized('Authentication required');
      }
      if (permission !== null && !can(request.account, permission)) {
        throw httpErrors.forbidden('Access denied');
      }
    });
  },
  { name: 'auth', dependencies: ['session', 'company'] },
);

/** The signed-in account, on a route the hook already required one for. */
export function accountOf(request: FastifyRequest): Account {
  if (!request.account) {
    throw httpErrors.unauthorized('Authentication required');
  }
  return request.account;
}
