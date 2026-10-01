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

import { accountOf } from '../../plugins/auth';
import { apiError } from '../../plugins/errors';
import { csrfToken, signIn, signOut } from '../../plugins/session';
import { presentAccessKey } from './access-key';
import { consumerAccount, staffAccount, toAccountResponse } from './account';
import { loginWithKey, loginWithPassword, registerAnonymous, registerConsumer } from './accounts';
import { type GovBrClient, cpfOf } from './govbr';
import { findRole, resolveGovLogin } from './staff';

// Consumers sign in with a password or an access key; staff only through
// Gov.br. Nothing here can produce staff access for a consumer.
export const authRoutes: FastifyPluginAsyncZod<{ govBr: GovBrClient | null }> = async (
  app,
  { govBr },
) => {
  const publicRoute = { access: 'public' } as const;

  app.get(
    '/api/auth/csrf',
    { config: publicRoute, schema: { response: { 200: CsrfResponse } } },
    (request) => csrfToken(request),
  );

  // Reports state without creating a session: a visitor gets no cookie here.
  app.get(
    '/api/auth/session',
    { config: publicRoute, schema: { response: { 200: AuthSessionResponse } } },
    (request) => ({
      authenticated: request.account !== null,
      account: request.account ? toAccountResponse(request.account) : null,
    }),
  );

  app.get('/api/auth/me', { schema: { response: { 200: AccountResponse } } }, (request) =>
    toAccountResponse(accountOf(request)),
  );

  app.post(
    '/api/auth/register',
    { config: publicRoute, schema: { body: RegisterRequest, response: { 201: AccountResponse } } },
    async (request, reply) => {
      const created = await registerConsumer(app.db, request.body);
      return reply.code(201).send(toAccountResponse(consumerAccount(created)));
    },
  );

  // The key is shown in this response only; it cannot be recovered.
  app.post(
    '/api/auth/anonymous',
    { config: publicRoute, schema: { response: { 201: AnonymousRegistrationResponse } } },
    async (request, reply) => {
      const { consumer, key } = await registerAnonymous(app.db);
      const account = consumerAccount(consumer);
      await signIn(request, account);
      return reply
        .code(201)
        .send({ account: toAccountResponse(account), accessKey: presentAccessKey(key) });
    },
  );

  app.post(
    '/api/auth/login',
    { config: publicRoute, schema: { body: LoginRequest, response: { 200: AccountResponse } } },
    async (request) => {
      const account = consumerAccount(
        await loginWithPassword(app.db, request.body.email, request.body.password),
      );
      await signIn(request, account);
      return toAccountResponse(account);
    },
  );

  app.post(
    '/api/auth/key',
    { config: publicRoute, schema: { body: KeyLoginRequest, response: { 200: AccountResponse } } },
    async (request) => {
      const account = consumerAccount(await loginWithKey(app.db, request.body.key));
      await signIn(request, account);
      return toAccountResponse(account);
    },
  );

  // Public so a stale session can always be cleared; still needs the CSRF token.
  app.post(
    '/api/auth/logout',
    { config: publicRoute, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      await signOut(request, reply);
      return reply.code(204).send(null);
    },
  );

  // Without a Gov.br client these routes do not exist and staff cannot sign in.
  // The paths are Spring Security's, so a client already registered keeps its redirect URI.
  if (!govBr) {
    return;
  }

  app.get('/oauth2/authorization/govbr', { config: publicRoute }, async (request, reply) => {
    const { url, pending } = await govBr.start();
    request.session.govBr = pending;
    return reply.redirect(url.href);
  });

  app.get('/login/oauth2/code/govbr', { config: publicRoute }, async (request, reply) => {
    const pending = request.session.govBr;
    delete request.session.govBr;
    if (!pending) {
      return reply.code(401).send(apiError('No Gov.br login is in progress'));
    }
    const queryStart = request.url.indexOf('?');
    let identity;
    try {
      identity = await govBr.finish(
        queryStart === -1 ? '' : request.url.slice(queryStart),
        pending,
      );
    } catch (error) {
      request.log.warn({ err: error }, 'Gov.br login failed');
      return reply.code(401).send(apiError('The Gov.br login could not be completed'));
    }
    // Gov.br authorizes nothing: only a provisioned employee gets in, with their role's permissions.
    const employee = await resolveGovLogin(
      app.db,
      cpfOf(identity, govBr.config.cpfClaim),
      identity.subject,
    );
    const role = employee ? await findRole(app.db, employee.roleId) : null;
    if (!employee || !role) {
      return reply
        .code(401)
        .send(apiError('This Gov.br account is not provisioned as staff for this installation.'));
    }
    await signIn(request, staffAccount(employee, role));
    return reply.redirect(govBr.config.postLoginRedirect);
  });
};
