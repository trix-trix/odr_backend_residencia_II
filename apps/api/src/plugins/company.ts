import { httpErrors } from '@fastify/sensible';
import { COMPANY_HEADER_NAME, CompanySlug } from '@residencia/contracts';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';

import type { Company } from '../db/schema';
import { findCompanyBySlug } from '../modules/companies/companies';

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * `none` for routes that run before a company is known, or outside one. `query` for a route a
     * browser opens as a plain link, which cannot carry the header: without X-Company the company
     * is read from `?company=<slug>`. Never set it on a route a script calls, or on one that
     * changes anything: it exists for read-only navigations.
     */
    company?: 'none' | 'query';
  }
  interface FastifyRequest {
    company: Company | null;
  }
}

/**
 * Names the company a request belongs to, from the X-Company header, before
 * anything else looks at the request. A missing, malformed, unknown or disabled
 * slug is 404 'Company not found', the same answer for every path, so it maps
 * nothing. Only after that does the access hook turn an unauthenticated visitor
 * away with 401, which means a visitor who names a real company still cannot
 * tell which paths exist.
 *
 * Opt out with `company: 'none'`. `signed-url` routes are exempt too: their
 * signature is the authorization, and a storage client sends no headers.
 *
 * A route may instead opt in to `company: 'query'`: when the header is absent, the slug comes
 * from the `company` query parameter, validated and answered exactly the same way. A header that
 * is present always wins, so a bad one is never rescued by the query. The session check that
 * follows is unchanged: a session issued for another company still counts as signed out.
 */
export default fp(
  async (app) => {
    app.decorateRequest('company', null);

    const header = COMPANY_HEADER_NAME.toLowerCase();
    app.addHook('onRequest', async (request) => {
      const { access, company } = request.routeOptions.config;
      if (company === 'none' || access === 'signed-url') {
        return;
      }
      const named =
        company === 'query' && request.headers[header] === undefined
          ? (request.query as Record<string, unknown> | null)?.['company']
          : request.headers[header];
      const slug = CompanySlug.safeParse(named);
      const found = slug.success ? await findCompanyBySlug(app.db, slug.data) : null;
      if (!found) {
        throw httpErrors.notFound('Company not found');
      }
      request.company = found;
    });
  },
  { name: 'company', dependencies: ['db'] },
);

/** The company of a request on a route that did not opt out. */
export function companyOf(request: FastifyRequest): Company {
  if (!request.company) {
    throw httpErrors.notFound('Company not found');
  }
  return request.company;
}
