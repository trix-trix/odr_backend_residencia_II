import { and, eq } from 'drizzle-orm';

import { type Database, withCompany } from '../../db';
import { consumer, employee, role } from '../../db/schema';
import { type Account, consumerAccount, staffAccount } from './account';

/**
 * The account a stored session stands for, as the database holds it now, or null when it no
 * longer may act: the row is gone or disabled, or its password changed after the session began. The auth hook calls this on every request, so
 * disabling an employee, changing their role or sector or editing the role's permissions or
 * scope takes effect on their very next request. One query: for staff, the employee joined to
 * their role. The result is built by the same functions that build the principal at login, so
 * the two cannot drift apart.
 */
export async function currentAccount(db: Database, stored: Account): Promise<Account | null> {
  return withCompany(db, stored.companyId, async (tx) => {
    if (stored.kind === 'CONSUMER') {
      const [found] = await tx.select().from(consumer).where(eq(consumer.id, stored.id));
      // A password reset raises the generation, ending every session issued before it.
      return found?.enabled && found.sessionGeneration === stored.sessionGeneration
        ? consumerAccount(found)
        : null;
    }
    const [found] = await tx
      .select({ employee, role })
      .from(employee)
      .innerJoin(role, and(eq(role.companyId, employee.companyId), eq(role.id, employee.roleId)))
      .where(eq(employee.id, stored.id));
    // A password change or reset raises the generation, ending every session issued before it.
    return found?.employee.enabled && found.employee.sessionGeneration === stored.sessionGeneration
      ? staffAccount(found.employee, found.role)
      : null;
  });
}
