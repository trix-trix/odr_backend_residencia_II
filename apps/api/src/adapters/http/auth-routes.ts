import {
  AccountResponse,
  AnonymousRegistrationResponse,
  AuthSessionResponse,
  CsrfResponse,
  KeyLoginRequest,
  LoginRequest,
  RegisterRequest,
} from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { ConsumerAccounts } from '../../core/services/consumer-accounts';
import { consumerPrincipal, toAccountResponse } from '../security/principal';
import { csrfToken, endSession, establishSession } from '../security/session';
import { principalOf } from './access';

/**
 * Sign-in for consumers, and the session state every client reads. Staff sign
 * in through Gov.br only; nothing here can produce staff access.
 */
export const authRoutes: FastifyPluginAsyncZod<{ accounts: ConsumerAccounts }> = async (
  app,
  { accounts },
) => {
  app.get(
    '/api/auth/csrf',
    { config: { access: 'public' }, schema: { response: { 200: CsrfResponse } } },
    (request) => csrfToken(request),
  );

  // Reports state without creating a session: a visitor gets no cookie here.
  app.get(
    '/api/auth/session',
    { config: { access: 'public' }, schema: { response: { 200: AuthSessionResponse } } },
    (request) => ({
      authenticated: request.principal !== null,
      account: request.principal ? toAccountResponse(request.principal) : null,
    }),
  );

  app.get('/api/auth/me', { schema: { response: { 200: AccountResponse } } }, (request) =>
    toAccountResponse(principalOf(request)),
  );

  /** Public registration creates an identified consumer, never staff, and does not sign in. */
  app.post(
    '/api/auth/register',
    {
      config: { access: 'public' },
      schema: { body: RegisterRequest, response: { 201: AccountResponse } },
    },
    async (request, reply) => {
      const { name, email, password } = request.body;
      const created = await accounts.register(name, email, password);
      return reply.code(201).send(toAccountResponse(consumerPrincipal(created)));
    },
  );

  /**
   * Creates a consumer with no identifying detail, signs them in and returns
   * their key. The key is shown here once and never again: only its hash is
   * stored, and there is no contact detail to recover it through.
   */
  app.post(
    '/api/auth/anonymous',
    {
      config: { access: 'public' },
      schema: { response: { 201: AnonymousRegistrationResponse } },
    },
    async (request, reply) => {
      const { consumer, key } = await accounts.registerAnonymous();
      const principal = consumerPrincipal(consumer);
      await establishSession(request, principal);
      return reply
        .code(201)
        .send({ account: toAccountResponse(principal), accessKey: key.presented });
    },
  );

  app.post(
    '/api/auth/login',
    {
      config: { access: 'public' },
      schema: { body: LoginRequest, response: { 200: AccountResponse } },
    },
    async (request) => {
      const consumer = await accounts.authenticateWithPassword(
        request.body.email,
        request.body.password,
      );
      const principal = consumerPrincipal(consumer);
      await establishSession(request, principal);
      return toAccountResponse(principal);
    },
  );

  /** Signs an anonymous consumer back in with their access key. */
  app.post(
    '/api/auth/key',
    {
      config: { access: 'public' },
      schema: { body: KeyLoginRequest, response: { 200: AccountResponse } },
    },
    async (request) => {
      const consumer = await accounts.authenticateWithKey(request.body.key);
      const principal = consumerPrincipal(consumer);
      await establishSession(request, principal);
      return toAccountResponse(principal);
    },
  );

  /** Public, so a stale session can always be cleared, but still needs the CSRF token. */
  app.post(
    '/api/auth/logout',
    { config: { access: 'public' }, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      await endSession(request, reply);
      return reply.code(204).send(null);
    },
  );
};
