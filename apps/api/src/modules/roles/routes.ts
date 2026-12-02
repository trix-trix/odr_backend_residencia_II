import { httpErrors } from '@fastify/sensible';
import {
  IdParam,
  RoleDetail,
  RoleList,
  UpdateRolePermissionsRequest,
  UpdateRoleRequest,
} from '@residencia/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { isUniqueViolation, withCompany } from '../../db';
import { type Role, role } from '../../db/schema';
import { accountOf } from '../../plugins/auth';
import { companyOf } from '../../plugins/company';
import { recordAuditEvent } from '../reports/audit';
import {
  CONFIGURE_SCOPE,
  assertAdministratorRemains,
  keepsConfigure,
  lockAdministrators,
} from '../permissions/lockout';
import { fromMask, toMask, unknownBits } from '../permissions/permissions';
import { assertExpectedVersion, versionConflict } from '../../lib/expected-version';

const access = { permission: 'INSTALLATION_CONFIGURE' } as const;

const configureNeedsInstallation =
  'A role that holds INSTALLATION_CONFIGURE must have the INSTALLATION scope';

const roleChanged = 'The role changed meanwhile; reload and try again';

const toResponse = (found: Role): RoleDetail => ({
  id: found.id,
  code: found.code,
  name: found.name,
  scope: found.scope,
  permissions: fromMask(found.permissionMask),
  description: found.description,
  systemRole: found.systemRole,
  version: found.version,
});

export const roleRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get(
    '/api/admin/roles',
    { config: { access }, schema: { response: { 200: RoleList } } },
    async (request) =>
      (
        await withCompany(app.db, companyOf(request).id, (tx) =>
          tx.select().from(role).orderBy(asc(role.name), asc(role.id)),
        )
      ).map(toResponse),
  );

  // Name, description and scope. A role holding INSTALLATION_CONFIGURE keeps the INSTALLATION
  // scope (409 otherwise; the database enforces it too). A seeded role keeps its immutable `code`
  // whatever it is renamed to, and there is no delete route, so none can be removed either.
  app.patch(
    '/api/admin/roles/:id',
    {
      config: { access },
      schema: { params: IdParam, body: UpdateRoleRequest, response: { 200: RoleDetail } },
    },
    async (request) => {
      const patch = request.body;
      const companyId = companyOf(request).id;
      try {
        return toResponse(
          await withCompany(app.db, companyId, async (tx) => {
            // Narrowing a scope takes the same lock as the writes that can remove an
            // administrator, so it cannot interleave with a permissions edit adding the bit.
            const narrows = patch.scope !== undefined && patch.scope !== CONFIGURE_SCOPE;
            if (narrows) {
              await lockAdministrators(tx, companyId);
            }
            const [current] = await tx.select().from(role).where(eq(role.id, request.params.id));
            if (!current) {
              throw httpErrors.notFound('Role not found');
            }
            assertExpectedVersion(patch.version, current.version, roleChanged);
            if (narrows && keepsConfigure(current.permissionMask)) {
              throw httpErrors.conflict(configureNeedsInstallation);
            }
            const [updated] = await tx
              .update(role)
              .set({
                name: patch.name,
                description: patch.description,
                scope: patch.scope,
                updatedAt: new Date(),
                version: sql`${role.version} + 1`,
              })
              .where(and(eq(role.id, current.id), eq(role.version, current.version)))
              .returning();
            if (!updated) {
              throw versionConflict(roleChanged);
            }
            await recordAuditEvent(tx, companyId, {
              employeeId: accountOf(request).id,
              action: 'ROLE_UPDATED',
              targetType: 'ROLE',
              targetId: updated.id,
              metadata: {
                name: updated.name,
                description: updated.description,
                scope: updated.scope,
              },
            });
            return updated;
          }),
        );
      } catch (error) {
        if (isUniqueViolation(error, 'role_name_unique')) {
          throw httpErrors.conflict('A role with this name already exists');
        }
        throw error;
      }
    },
  );

  // Replaces the whole set. Bits this build does not know are left as they are, so an older
  // build editing a newer row does not erase permissions it cannot name.
  app.put(
    '/api/admin/roles/:id/permissions',
    {
      config: { access },
      schema: {
        params: IdParam,
        body: UpdateRolePermissionsRequest,
        response: { 200: RoleDetail },
      },
    },
    async (request) => {
      const companyId = companyOf(request).id;
      const requested = toMask(request.body.permissions);
      return toResponse(
        await withCompany(app.db, companyId, async (tx) => {
          const dropsConfigure = !keepsConfigure(requested);
          if (dropsConfigure) {
            await lockAdministrators(tx, companyId);
          }
          const [current] = await tx.select().from(role).where(eq(role.id, request.params.id));
          if (!current) {
            throw httpErrors.notFound('Role not found');
          }
          assertExpectedVersion(request.body.version, current.version, roleChanged);
          if (keepsConfigure(requested) && current.scope !== CONFIGURE_SCOPE) {
            throw httpErrors.conflict(configureNeedsInstallation);
          }
          const [updated] = await tx
            .update(role)
            .set({
              permissionMask: requested | unknownBits(current.permissionMask),
              updatedAt: new Date(),
              version: sql`${role.version} + 1`,
            })
            .where(and(eq(role.id, current.id), eq(role.version, current.version)))
            .returning();
          if (!updated) {
            throw versionConflict(roleChanged);
          }
          if (dropsConfigure) {
            await assertAdministratorRemains(tx, companyId);
          }
          await recordAuditEvent(tx, companyId, {
            employeeId: accountOf(request).id,
            action: 'ROLE_PERMISSIONS_UPDATED',
            targetType: 'ROLE',
            targetId: updated.id,
            metadata: {
              permissions: fromMask(updated.permissionMask),
            },
          });
          return updated;
        }),
      );
    },
  );
};
