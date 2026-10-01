import type { FastifyPluginAsync } from 'fastify';

import type { EmployeeAccess } from '../../core/services/employee-access';
import { type GovBrClient, cpfOf } from '../security/govbr';
import { employeePrincipal } from '../security/principal';
import { establishSession } from '../security/session';
import { apiError } from './errors';

/**
 * Staff sign-in. Installed only when a Gov.br client is configured; without
 * one these paths do not exist and staff cannot sign in at all.
 *
 * The paths are Spring Security's defaults, so a client registered with
 * Gov.br for the Java build keeps its redirect URI.
 *
 * Gov.br authenticates but authorizes nothing: any citizen holds an account
 * there. The login fails unless an employee row already exists for the
 * verified CPF, and authorities come from that row's role, never from the
 * provider.
 */
export const govBrRoutes: FastifyPluginAsync<{
  govBr: GovBrClient;
  employees: EmployeeAccess;
}> = async (app, { govBr, employees }) => {
  app.get(
    '/oauth2/authorization/govbr',
    { config: { access: 'public' } },
    async (request, reply) => {
      const { url, pending } = await govBr.start();
      request.session.govBr = pending;
      return reply.redirect(url.href);
    },
  );

  app.get('/login/oauth2/code/govbr', { config: { access: 'public' } }, async (request, reply) => {
    const pending = request.session.govBr;
    delete request.session.govBr;
    if (!pending) {
      return reply.code(401).send(apiError('No Gov.br login is in progress'));
    }
    const query = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
    let identity;
    try {
      identity = await govBr.finish(query, pending);
    } catch (error) {
      request.log.warn({ err: error }, 'Gov.br login failed');
      return reply.code(401).send(apiError('The Gov.br login could not be completed'));
    }

    const employee = await employees.resolveGovLogin(
      cpfOf(identity, govBr.config.cpfClaim),
      identity.subject,
    );
    if (!employee) {
      return reply
        .code(401)
        .send(apiError('This Gov.br account is not provisioned as staff for this installation.'));
    }
    const role = await employees.findRole(employee.roleId);
    if (!role) {
      return reply.code(401).send(apiError("The employee's role no longer exists."));
    }
    await establishSession(request, employeePrincipal(employee, role));
    return reply.redirect(govBr.config.postLoginRedirect);
  });
};
