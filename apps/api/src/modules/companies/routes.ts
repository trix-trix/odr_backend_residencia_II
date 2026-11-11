import { CompanyResponse, CompanySignupRequest } from '@residencia/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { rateLimit } from '../../plugins/rate-limit';
import { createCompany, toCompanyResponse } from './companies';

export const companyRoutes: FastifyPluginAsyncZod = async (app) => {
  // Public by necessity: a company does not exist yet to be signed in to. Still needs a CSRF
  // token, and each signup writes a company, three roles and an employee, hence the IP limit.
  app.post(
    '/api/companies',
    {
      config: { access: 'public', company: 'none' },
      preHandler: rateLimit(app, {
        name: 'company-signup',
        max: app.config.companySignupRateLimit,
        windowSeconds: 60,
        keyBy: 'ip',
      }),
      schema: { body: CompanySignupRequest, response: { 201: CompanyResponse } },
    },
    async (request, reply) =>
      reply.code(201).send(toCompanyResponse(await createCompany(app.db, request.body))),
  );
};
