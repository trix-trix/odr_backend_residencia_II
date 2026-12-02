import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';

import type { Executor } from '../../db';
import { consumer, passwordResetToken } from '../../db/schema';
import { normalizeEmail } from './accounts';
import { hashPassword } from './password';

/** How long a reset link works. */
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

// 32 random bytes: a guess is hopeless, so a fast hash suffices and lookup stays one index probe.
const hashToken = (token: string) => createHash('sha256').update(token, 'utf8').digest('hex');

const invalidLink = () => httpErrors.badRequest('This reset link is invalid or has expired');

/**
 * Issues a reset token for the identified, enabled consumer holding `email`, replacing any earlier
 * one, so only the newest link works. Returns null, writing nothing, when no such account exists:
 * the route answers the same either way. The token is returned once and only its hash is stored.
 */
export async function issuePasswordReset(
  tx: Executor,
  companyId: string,
  email: string,
  now = new Date(),
): Promise<{ token: string; email: string } | null> {
  const [found] = await tx
    .select({ id: consumer.id, email: consumer.email, enabled: consumer.enabled })
    .from(consumer)
    .where(eq(consumer.email, normalizeEmail(email)));
  if (!found?.email || !found.enabled) {
    return null;
  }
  await tx.delete(passwordResetToken).where(eq(passwordResetToken.consumerId, found.id));
  const token = randomBytes(32).toString('base64url');
  await tx.insert(passwordResetToken).values({
    id: randomUUID(),
    version: 0,
    companyId,
    consumerId: found.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    createdAt: now,
  });
  return { token, email: found.email };
}

/**
 * Sets a new password from a reset token and ends every session of the account by raising its
 * session generation. The token is claimed with a conditional update, so two requests racing on
 * one link cannot both succeed. Unknown, used and expired tokens read the same.
 */
export async function resetPassword(
  tx: Executor,
  token: string,
  password: string,
  now = new Date(),
): Promise<void> {
  const [claimed] = await tx
    .update(passwordResetToken)
    .set({ usedAt: now, version: sql`${passwordResetToken.version} + 1` })
    .where(
      and(
        eq(passwordResetToken.tokenHash, hashToken(token)),
        isNull(passwordResetToken.usedAt),
        gt(passwordResetToken.expiresAt, now),
      ),
    )
    .returning({ consumerId: passwordResetToken.consumerId });
  if (!claimed) {
    throw invalidLink();
  }
  const [updated] = await tx
    .update(consumer)
    .set({
      passwordHash: await hashPassword(password),
      sessionGeneration: sql`${consumer.sessionGeneration} + 1`,
      updatedAt: now,
      version: sql`${consumer.version} + 1`,
    })
    .where(
      and(
        eq(consumer.id, claimed.consumerId),
        eq(consumer.enabled, true),
        sql`${consumer.email} IS NOT NULL`,
      ),
    )
    .returning({ id: consumer.id });
  if (!updated) {
    throw invalidLink();
  }
  await tx.delete(passwordResetToken).where(eq(passwordResetToken.consumerId, updated.id));
}
