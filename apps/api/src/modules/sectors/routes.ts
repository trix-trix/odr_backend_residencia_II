import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  CreateSectorRequest,
  IdParam,
  SectorList,
  SectorResponse,
  UpdateSectorRequest,
} from '@residencia/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { isUniqueViolation, withCompany } from '../../db';
import { sector } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import type { Account } from '../auth/account';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';

const access = { permission: 'SECTOR_MANAGE' } as const;

const sectorChanged = 'The sector changed meanwhile; reload and try again';

const selection = {
  id: sector.id,
  name: sector.name,
  description: sector.description,
  enabled: sector.enabled,
  version: sector.version,
};

// Writes need SECTOR_MANAGE, and the role's scope bounds to what: only INSTALLATION
// reaches every sector. Any narrower scope (SECTOR, and FILIAL and SELF until their reach is
// defined) is limited to the employee's own sector. The scope is read from the role per request.
const reachesEverySector = (account: Account) =>
  account.kind === 'EMPLOYEE' && account.scope === 'INSTALLATION';
const ownSector = (account: Account) => (account.kind === 'EMPLOYEE' ? account.sectorId : null);

export const sectorRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/company/sectors',
    { config: { access: 'authenticated' }, schema: { response: { 200: SectorList } } },
    async (request) => {
      // Routing work needs the whole list, so reading is open to any staff account, whatever
      // its permissions or scope. Consumers are refused; only the writes are scoped.
      if (accountOf(request).kind !== 'EMPLOYEE') {
        throw httpErrors.forbidden('Access denied');
      }
      return withCompany(app.db, companyOf(request).id, (tx) =>
        tx.select(selection).from(sector).orderBy(asc(sector.name), asc(sector.id)),
      );
    },
  );

  app.post(
    '/api/company/sectors',
    {
      config: { access },
      schema: { body: CreateSectorRequest, response: { 201: SectorResponse } },
    },
    async (request, reply) => {
      if (!reachesEverySector(accountOf(request))) {
        throw httpErrors.forbidden('Access denied');
      }
      const companyId = companyOf(request).id;
      const input = request.body;
      try {
        const created = await withCompany(app.db, companyId, async (tx) => {
          const now = new Date();
          const [row] = await tx
            .insert(sector)
            .values({
              id: randomUUID(),
              version: 0,
              companyId,
              name: input.name,
              description: input.description ?? null,
              enabled: true,
              createdAt: now,
              updatedAt: now,
            })
            .returning(selection);
          if (!row) {
            throw new Error('Sector insert returned no row');
          }
          return row;
        });
        return await reply.code(201).send(created);
      } catch (error) {
        return duplicateName(error);
      }
    },
  );

  app.patch(
    '/api/company/sectors/:id',
    {
      config: { access },
      schema: { params: IdParam, body: UpdateSectorRequest, response: { 200: SectorResponse } },
    },
    async (request) => {
      const account = accountOf(request);
      const { id } = request.params;
      // Another sector is not the caller's to know about: the same 404 as one that is missing.
      if (!reachesEverySector(account) && id !== ownSector(account)) {
        throw httpErrors.notFound('Sector not found');
      }
      const patch = request.body;
      try {
        return await withCompany(app.db, companyOf(request).id, async (tx) => {
          const [current] = await tx
            .select({ version: sector.version })
            .from(sector)
            .where(eq(sector.id, id));
          if (!current) {
            throw httpErrors.notFound('Sector not found');
          }
          assertExpectedVersion(patch.version, current.version, sectorChanged);
          const [updated] = await tx
            .update(sector)
            .set({
              name: patch.name,
              description: patch.description,
              enabled: patch.enabled,
              updatedAt: new Date(),
              version: sql`${sector.version} + 1`,
            })
            .where(and(eq(sector.id, id), eq(sector.version, current.version)))
            .returning(selection);
          if (!updated) {
            throw versionConflict(sectorChanged);
          }
          return updated;
        });
      } catch (error) {
        return duplicateName(error);
      }
    },
  );
};

function duplicateName(error: unknown): never {
  if (isUniqueViolation(error, 'sector_name_unique')) {
    throw httpErrors.conflict('A sector with this name already exists');
  }
  throw error;
}
