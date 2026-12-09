import {
  AccountResponse,
  AnonymousRegistrationResponse,
  AuthSessionResponse,
  ChangePasswordRequest,
  CompanySlug,
  CsrfResponse,
  KeyLoginRequest,
  LoginRequest,
  PasswordResetConfirmRequest,
  PasswordResetRequest,
  RegisterRequest,
  StaffLoginRequest,
  type StaffSignIn,
  UpgradeAnonymousRequest,
} from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { httpErrors } from '@fastify/sensible';

import { withCompany } from '../../db';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { apiError } from '../../plugins/errors';
import { rateLimit } from '../../plugins/rate-limit';
import { csrfToken, signIn, signOut } from '../../plugins/session';
import { presentAccessKey } from './access-key';
import { consumerAccount, toAccountResponse } from './account';
import { changePassword } from './change-password';
import {
  loginWithKey,
  loginWithPassword,
  registerAnonymous,
  registerConsumer,
  upgradeAnonymousConsumer,
} from './accounts';
import { findCompanyById, findCompanyBySlug } from '../companies/companies';
import { PASSWORD_RESET_TTL_MS, issuePasswordReset, resetPassword } from './password-reset';
import { type GovBrClient, cpfOf } from './govbr';
import { accountForEmployee, loginStaffWithPassword, resolveGovLogin } from './staff';

// Consumers sign in with a password or an access key; staff with their CPF and password, or
// through Gov.br when a client is configured. Nothing here can produce staff access for a
// consumer: the two kinds live in separate tables and each login reads only its own. Every
// account lives in one company, named by the X-Company header (by `?company=` for the Gov.br
// navigation), and a session is good for that company alone.
export const authRoutes: FastifyPluginAsyncZod<{ govBr: GovBrClient | null }> = async (
  app,
  { govBr },
) => {
  const publicRoute = { access: 'public' } as const;
  // Routes that need no company: the CSRF token predates choosing one, and a stale session can
  // be cleared whichever company it was for.
  const companyFreeRoute = { access: 'public', company: 'none' } as const;
  const limits = app.config.authRateLimits;
  // What staff have besides CPF and password.
  const staffSignIn: StaffSignIn = govBr ? 'GOVBR' : 'NONE';
  // By IP, never by account: these endpoints mint or accept accounts, so an account-keyed
  // bucket would be a fresh one for anyone who can make an account.
  const limit = (name: keyof typeof limits) =>
    rateLimit(app, { name: `auth-${name}`, max: limits[name], windowSeconds: 60, keyBy: 'ip' });

  app.get(
    '/api/auth/csrf',
    { config: companyFreeRoute, schema: { response: { 200: CsrfResponse } } },
    (request) => csrfToken(request),
  );

  // Reports state without creating a session: a visitor gets no cookie here.
  app.get(
    '/api/auth/session',
    { config: publicRoute, schema: { response: { 200: AuthSessionResponse } } },
    (request) => {
      const { slug, tradeName } = companyOf(request);
      return {
        authenticated: request.account !== null,
        account: request.account ? toAccountResponse(request.account) : null,
        company: { slug, name: tradeName },
        staffSignIn,
      };
    },
  );

  app.get('/api/auth/me', { schema: { response: { 200: AccountResponse } } }, (request) =>
    toAccountResponse(accountOf(request)),
  );

  app.post(
    '/api/auth/register',
    {
      config: publicRoute,
      preHandler: limit('register'),
      schema: { body: RegisterRequest, response: { 201: AccountResponse } },
    },
    async (request, reply) => {
      const { id } = companyOf(request);
      const created = await withCompany(app.db, id, (tx) => registerConsumer(tx, id, request.body));
      return reply.code(201).send(toAccountResponse(consumerAccount(created)));
    },
  );

  // The key is shown in this response only; it cannot be recovered.
  app.post(
    '/api/auth/anonymous',
    {
      config: publicRoute,
      preHandler: limit('anonymous'),
      schema: { response: { 201: AnonymousRegistrationResponse } },
    },
    async (request, reply) => {
      const { id } = companyOf(request);
      const { consumer, key } = await withCompany(app.db, id, (tx) => registerAnonymous(tx, id));
      const account = consumerAccount(consumer);
      await signIn(request, account);
      return reply
        .code(201)
        .send({ account: toAccountResponse(account), accessKey: presentAccessKey(key) });
    },
  );

  app.post(
    '/api/auth/login',
    {
      config: publicRoute,
      preHandler: limit('login'),
      schema: { body: LoginRequest, response: { 200: AccountResponse } },
    },
    async (request) => {
      const found = await withCompany(app.db, companyOf(request).id, (tx) =>
        loginWithPassword(tx, request.body.email, request.body.password),
      );
      const account = consumerAccount(found);
      await signIn(request, account);
      return toAccountResponse(account);
    },
  );

  app.post(
    '/api/auth/key',
    {
      config: publicRoute,
      preHandler: limit('key'),
      schema: { body: KeyLoginRequest, response: { 200: AccountResponse } },
    },
    async (request) => {
      const found = await withCompany(app.db, companyOf(request).id, (tx) =>
        loginWithKey(tx, request.body.key),
      );
      const account = consumerAccount(found);
      await signIn(request, account);
      return toAccountResponse(account);
    },
  );

  // Always 204, whether or not the e-mail belongs to an account, so the answer discloses nothing.
  // The e-mail is sent after the transaction commits and without awaiting it, so neither a slow
  // mail server nor its failure shows in the response. It is not routed through the notification
  // outbox on purpose: the link carries the token, which must never rest in the database.
  app.post(
    '/api/auth/password-reset/request',
    {
      config: publicRoute,
      preHandler: limit('passwordReset'),
      schema: { body: PasswordResetRequest, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const company = companyOf(request);
      const issued = await withCompany(app.db, company.id, (tx) =>
        issuePasswordReset(tx, company.id, request.body.email),
      );
      if (issued) {
        // The token goes after `#`, so it never reaches a server log or a Referer header.
        const link = `${app.config.publicWebUrl}/e/${company.slug}/redefinir-senha#token=${issued.token}`;
        const minutes = PASSWORD_RESET_TTL_MS / 60_000;
        app.mailer
          .send({
            to: issued.email,
            subject: `Redefinição de senha — ${company.tradeName}`,
            text: [
              'Recebemos um pedido para redefinir a senha da sua conta.',
              '',
              `Para escolher uma nova senha, abra este link em até ${minutes} minutos:`,
              link,
              '',
              'O link só pode ser usado uma vez. Ao trocar a senha, você sai de todos os aparelhos.',
              'Se você não pediu a redefinição, ignore este e-mail: sua senha continua a mesma.',
            ].join('\n'),
          })
          // Never the address or the link: the error's class name is enough to investigate.
          .catch((error: unknown) => {
            request.log.error(
              { errorClass: error instanceof Error ? error.name : typeof error },
              'Password reset e-mail failed',
            );
          });
      }
      return reply.code(204).send(null);
    },
  );

  app.post(
    '/api/auth/password-reset/confirm',
    {
      config: publicRoute,
      preHandler: limit('passwordReset'),
      schema: { body: PasswordResetConfirmRequest, response: { 204: z.null() } },
    },
    async (request, reply) => {
      await withCompany(app.db, companyOf(request).id, (tx) =>
        resetPassword(tx, request.body.token, request.body.password),
      );
      return reply.code(204).send(null);
    },
  );

  // Converts an authenticated anonymous consumer into an identified account in place,
  // revoking the old access key and rotating the session.
  app.post(
    '/api/auth/upgrade',
    { schema: { body: UpgradeAnonymousRequest, response: { 200: AccountResponse } } },
    async (request) => {
      const caller = accountOf(request);
      if (caller.kind !== 'CONSUMER') {
        throw httpErrors.forbidden('Only anonymous consumers can upgrade their account');
      }
      if (!caller.anonymous) {
        throw httpErrors.conflict('Account is already identified');
      }
      const upgraded = await withCompany(app.db, companyOf(request).id, (tx) =>
        upgradeAnonymousConsumer(tx, caller.id, request.body),
      );
      const account = consumerAccount(upgraded);
      await signIn(request, account);
      return toAccountResponse(account);
    },
  );

  // Public so a stale session can always be cleared; still needs the CSRF token.
  app.post(
    '/api/auth/logout',
    { config: companyFreeRoute, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      await signOut(request, reply);
      return reply.code(204).send(null);
    },
  );

  // Shares the consumer login's per-IP bucket, so alternating between the two endpoints buys no
  // extra guesses.
  app.post(
    '/api/auth/staff-login',
    {
      config: publicRoute,
      preHandler: limit('login'),
      schema: { body: StaffLoginRequest, response: { 200: AccountResponse } },
    },
    async (request) => {
      const staff = await withCompany(app.db, companyOf(request).id, (tx) =>
        loginStaffWithPassword(tx, request.body.cpf, request.body.password),
      );
      await signIn(request, staff);
      return toAccountResponse(staff);
    },
  );

  // Any signed-in account with a password. Every other session of the account ends; this one is
  // re-issued (a new id and CSRF secret) so the caller stays signed in.
  app.post(
    '/api/auth/password',
    {
      preHandler: limit('login'),
      schema: { body: ChangePasswordRequest, response: { 204: z.null() } },
    },
    async (request, reply) => {
      const account = accountOf(request);
      const sessionGeneration = await withCompany(app.db, companyOf(request).id, (tx) =>
        changePassword(tx, account, request.body.currentPassword, request.body.newPassword),
      );
      await signIn(request, { ...account, sessionGeneration });
      return reply.code(204).send(null);
    },
  );

  // Without a Gov.br client these routes do not exist; staff sign in with their password.
  // The paths are Spring Security's, so a client already registered keeps its redirect URI.
  if (!govBr) {
    return;
  }

  // A browser navigation cannot carry the X-Company header, so the company rides in the query.
  // It is remembered in the session across the provider's redirect, and the callback signs in
  // within it, never within one named by the callback's own request.
  app.get(
    '/oauth2/authorization/govbr',
    { config: companyFreeRoute, schema: { querystring: z.object({ company: CompanySlug }) } },
    async (request, reply) => {
      const found = await findCompanyBySlug(app.db, request.query.company);
      if (!found) {
        throw httpErrors.notFound('Company not found');
      }
      const { url, pending } = await govBr.start();
      request.session.govBr = { ...pending, companyId: found.id };
      return reply.redirect(url.href);
    },
  );

  app.get('/login/oauth2/code/govbr', { config: companyFreeRoute }, async (request, reply) => {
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
    const loginCompany = await findCompanyById(app.db, pending.companyId);
    if (!loginCompany) {
      return reply.code(404).send(apiError('Company not found'));
    }
    // Gov.br authorizes nothing: only a provisioned employee of this company gets in, with their
    // role's permissions.
    const staff = await withCompany(app.db, pending.companyId, async (tx) =>
      accountForEmployee(
        tx,
        await resolveGovLogin(tx, cpfOf(identity, govBr.config.cpfClaim), identity.subject),
      ),
    );
    if (!staff) {
      return reply
        .code(401)
        .send(apiError('This Gov.br account is not provisioned as staff for this company.'));
    }
    await signIn(request, staff);
    // The frontend serves every company under /e/<slug>/ below its base URL.
    const base = govBr.config.postLoginRedirect.replace(/\/+$/, '');
    return reply.redirect(`${base}/e/${encodeURIComponent(loginCompany.slug)}/`);
  });
};
