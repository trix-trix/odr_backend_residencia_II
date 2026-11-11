import { httpErrors } from '@fastify/sensible';
import { and, count, eq, sql } from 'drizzle-orm';

import type { Transaction } from '../../db';
import { employee, role } from '../../db/schema';
import { toMask } from './permissions';

const CONFIGURE_MASK = toMask(['INSTALLATION_CONFIGURE']).toString();

/** A role may hold `INSTALLATION_CONFIGURE` only when its scope is the whole company. */
export const CONFIGURE_SCOPE = 'INSTALLATION';

/**
 * Editing staff and roles at runtime can leave a company with nobody able to edit staff and
 * roles again. A write that could remove an administrator (disabling one, moving one to another
 * role, taking `INSTALLATION_CONFIGURE` or the `INSTALLATION` scope from a role) calls `lockAdministrators` first and
 * `assertAdministratorRemains` after writing, in the same transaction.
 *
 * The lock is what makes the check sound: without it two requests that each remove a different
 * one of the last two administrators would both see the other still enabled and both commit.
 * It is one advisory lock per company, so such writes queue up and each, once it holds the lock,
 * reads what the one before it committed. Throwing rolls the write back with the transaction.
 */
export async function lockAdministrators(tx: Transaction, companyId: string): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtextextended(${`administrators:${companyId}`}, 0))`,
  );
}

export async function assertAdministratorRemains(
  tx: Transaction,
  companyId: string,
): Promise<void> {
  const [remaining] = await tx
    .select({ value: count() })
    .from(employee)
    .innerJoin(role, and(eq(role.companyId, employee.companyId), eq(role.id, employee.roleId)))
    .where(
      and(
        eq(employee.companyId, companyId),
        eq(employee.enabled, true),
        // The database refuses the bit on any other scope; the scope is still counted, so a row
        // that got past that would not keep a company looking administered.
        eq(role.scope, CONFIGURE_SCOPE),
        sql`(${role.permissionMask} & ${CONFIGURE_MASK}::bigint) <> 0`,
      ),
    );
  if (!remaining || remaining.value === 0) {
    throw httpErrors.conflict(
      'The company must keep at least one enabled employee who can administer it',
    );
  }
}

/** Whether a set of permissions keeps `INSTALLATION_CONFIGURE`. */
export const keepsConfigure = (mask: bigint) => (mask & toMask(['INSTALLATION_CONFIGURE'])) !== 0n;
