import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import {
  CategoryList,
  CategoryResponse,
  CreateCategoryRequest,
  IdParam,
  UpdateCategoryRequest,
} from '@residencia/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { type Executor, isUniqueViolation, withCompany } from '../../db';
import { category, sector } from '../../db/schema';
import { companyOf } from '../../plugins/company';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';

const categoryChanged = 'The category changed meanwhile; reload and try again';

const selection = {
  id: category.id,
  name: category.name,
  description: category.description,
  defaultSectorId: category.defaultSectorId,
  defaultPriority: category.defaultPriority,
  enabled: category.enabled,
  version: category.version,
};

// A body reference to a sector of another company, or none, is a client error. Row-level security
// hides other companies' sectors, so it reads the same as one that does not exist.
async function requireSector(tx: Executor, sectorId: string) {
  const [found] = await tx.select({ id: sector.id }).from(sector).where(eq(sector.id, sectorId));
  if (!found) {
    throw httpErrors.badRequest('Sector does not exist');
  }
}

function duplicateName(error: unknown): never {
  if (isUniqueViolation(error, 'category_name_unique')) {
    throw httpErrors.conflict('A category with this name already exists');
  }
  throw error;
}

const adminAccess = { permission: 'INSTALLATION_CONFIGURE' } as const;

export const categoryRoutes: FastifyPluginAsyncZod = async (app) => {
  // Read often (consumers filing a chamado) and changed rarely (admin only), so it is cached per
  // company under residencia:cache:categories and evicted on every write below.
  app.get('/api/categories', { schema: { response: { 200: CategoryList } } }, async (request) => {
    const companyId = companyOf(request).id;
    const cached = await app.cache.cached('categories', companyId, () =>
      withCompany(app.db, companyId, (tx) =>
        tx
          .select(selection)
          .from(category)
          .where(eq(category.enabled, true))
          .orderBy(asc(category.name), asc(category.id)),
      ),
    );
    // The loader always returns an array; the ?? only satisfies cached()'s nullable type.
    return cached ?? [];
  });

  // Administration, under /api/admin/: INSTALLATION_CONFIGURE, enforced by the access hook.
  app.get(
    '/api/admin/categories',
    { config: { access: adminAccess }, schema: { response: { 200: CategoryList } } },
    async (request) =>
      withCompany(app.db, companyOf(request).id, (tx) =>
        tx.select(selection).from(category).orderBy(asc(category.name), asc(category.id)),
      ),
  );

  app.post(
    '/api/admin/categories',
    {
      config: { access: adminAccess },
      schema: { body: CreateCategoryRequest, response: { 201: CategoryResponse } },
    },
    async (request, reply) => {
      const companyId = companyOf(request).id;
      const input = request.body;
      try {
        const created = await withCompany(app.db, companyId, async (tx) => {
          if (input.defaultSectorId) {
            await requireSector(tx, input.defaultSectorId);
          }
          const now = new Date();
          const [row] = await tx
            .insert(category)
            .values({
              id: randomUUID(),
              version: 0,
              companyId,
              name: input.name,
              description: input.description ?? null,
              defaultSectorId: input.defaultSectorId ?? null,
              defaultPriority: input.defaultPriority ?? null,
              enabled: true,
              createdAt: now,
              updatedAt: now,
            })
            .returning(selection);
          if (!row) {
            throw new Error('Category insert returned no row');
          }
          return row;
        });
        await app.cache.evict('categories', companyId);
        return await reply.code(201).send(created);
      } catch (error) {
        return duplicateName(error);
      }
    },
  );

  app.patch(
    '/api/admin/categories/:id',
    {
      config: { access: adminAccess },
      schema: { params: IdParam, body: UpdateCategoryRequest, response: { 200: CategoryResponse } },
    },
    async (request) => {
      const patch = request.body;
      const companyId = companyOf(request).id;
      try {
        const updated = await withCompany(app.db, companyId, async (tx) => {
          const [current] = await tx
            .select({ version: category.version })
            .from(category)
            .where(eq(category.id, request.params.id));
          if (!current) {
            throw httpErrors.notFound('Category not found');
          }
          assertExpectedVersion(patch.version, current.version, categoryChanged);
          if (patch.defaultSectorId) {
            await requireSector(tx, patch.defaultSectorId);
          }
          const [updated] = await tx
            .update(category)
            .set({
              name: patch.name,
              description: patch.description,
              defaultSectorId: patch.defaultSectorId,
              defaultPriority: patch.defaultPriority,
              enabled: patch.enabled,
              updatedAt: new Date(),
              version: sql`${category.version} + 1`,
            })
            .where(and(eq(category.id, request.params.id), eq(category.version, current.version)))
            .returning(selection);
          if (!updated) {
            throw versionConflict(categoryChanged);
          }
          return updated;
        });
        await app.cache.evict('categories', companyId);
        return updated;
      } catch (error) {
        return duplicateName(error);
      }
    },
  );
};
