import { httpErrors } from '@fastify/sensible';
import { and, eq, sql } from 'drizzle-orm';

import type { Executor } from '../../db';
import { consumer, employee } from '../../db/schema';
import type { Account } from './account';
import { hashPassword, verifyPassword } from './password';

/**
 * Replaces the signed-in account's password after checking the current one, and raises its
 * session generation, which ends every session issued before. Returns the new generation so the
 * caller can re-issue its own session. A wrong current password is 400, not 401: the caller is
 * signed in, and a 401 would read as the session having ended.
 */
export async function changePassword(
  tx: Executor,
  account: Account,
  currentPassword: string,
  newPassword: string,
): Promise<number> {
  const table = account.kind === 'EMPLOYEE' ? employee : consumer;
  const [found] = await tx
    .select({ passwordHash: table.passwordHash, version: table.version })
    .from(table)
    .where(eq(table.id, account.id));
  if (!found?.passwordHash) {
    // Anonymous consumers, and staff never given a password, have nothing to change.
    throw httpErrors.conflict('This account has no password to change');
  }
  if (!(await verifyPassword(currentPassword, found.passwordHash))) {
    throw httpErrors.badRequest('The current password is incorrect');
  }
  const [updated] = await tx
    .update(table)
    .set({
      passwordHash: await hashPassword(newPassword),
      sessionGeneration: sql`${table.sessionGeneration} + 1`,
      updatedAt: new Date(),
      version: sql`${table.version} + 1`,
    })
    .where(and(eq(table.id, account.id), eq(table.version, found.version)))
    .returning({ sessionGeneration: table.sessionGeneration });
  if (!updated) {
    throw httpErrors.conflict('The account changed meanwhile; try again');
  }
  return updated.sessionGeneration;
}
