import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import { and, eq, isNull } from 'drizzle-orm';

import { type Executor, isUniqueViolation } from '../../db';
import { type Consumer, consumer } from '../../db/schema';
import {
  type AccessKey,
  generateAccessKey,
  hashVerifier,
  parseAccessKey,
  verifierMatches,
} from './access-key';
import { hashPassword, verifyPassword } from './password';

// Every credential failure reads the same, so nothing reveals which accounts or keys exist.
const invalidCredentials = () => httpErrors.unauthorized('Invalid email or password');
const emailTaken = () => httpErrors.conflict('An account with this email already exists');

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

// Row-level security already confines these to the company of the transaction they run in
// (withCompany); the id is still written explicitly so the policy's check backs it up.
async function insertConsumer(
  db: Executor,
  companyId: string,
  values: Partial<typeof consumer.$inferInsert>,
) {
  const now = new Date();
  try {
    const [created] = await db
      .insert(consumer)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        createdAt: now,
        updatedAt: now,
        ...values,
      })
      .returning();
    if (!created) {
      throw new Error('Consumer insert returned no row');
    }
    return created;
  } catch (error) {
    // Also settles two registrations of one email racing each other.
    if (isUniqueViolation(error, 'consumer_email_unique')) {
      throw emailTaken();
    }
    throw error;
  }
}

async function findByEmail(db: Executor, email: string) {
  const [found] = await db.select().from(consumer).where(eq(consumer.email, email));
  return found;
}

/** Public registration only ever creates a consumer, and does not sign in. */
export async function registerConsumer(
  db: Executor,
  companyId: string,
  input: { name: string; email: string; password: string },
): Promise<Consumer> {
  const email = normalizeEmail(input.email);
  if (await findByEmail(db, email)) {
    throw emailTaken();
  }
  return insertConsumer(db, companyId, {
    name: input.name.trim(),
    email,
    passwordHash: await hashPassword(input.password),
  });
}

const MAX_KEY_ATTEMPTS = 5;

/** The returned key is the only copy; only its hash is stored. */
export async function registerAnonymous(
  db: Executor,
  companyId: string,
  issueKey: () => AccessKey = generateAccessKey,
): Promise<{ consumer: Consumer; key: AccessKey }> {
  for (let attempt = 0; attempt < MAX_KEY_ATTEMPTS; attempt++) {
    const key = issueKey();
    const now = new Date();
    const [created] = await db
      .insert(consumer)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        keySelector: key.selector,
        keyVerifierHash: hashVerifier(key.verifier),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: consumer.keySelector })
      .returning();
    if (created) {
      return { consumer: created, key };
    }
  }
  throw httpErrors.serviceUnavailable('Could not issue an access key; please try again');
}

export async function loginWithPassword(db: Executor, email: string, password: string) {
  const found = await findByEmail(db, normalizeEmail(email));
  const matches = await verifyPassword(password, found?.passwordHash ?? null);
  if (!found || !matches || !found.enabled) {
    throw invalidCredentials();
  }
  return found;
}

export async function loginWithKey(db: Executor, presented: string) {
  const key = parseAccessKey(presented);
  const [found] = key
    ? await db.select().from(consumer).where(eq(consumer.keySelector, key.selector))
    : [];
  if (!key || !found?.enabled || !verifierMatches(key.verifier, found.keyVerifierHash)) {
    throw invalidCredentials();
  }
  return found;
}

/**
 * Converts an anonymous consumer row into an identified email/password account in place and
 * revokes the previous access key in the same atomic UPDATE.
 */
export async function upgradeAnonymousConsumer(
  db: Executor,
  consumerId: string,
  input: { name: string; email: string; password: string },
): Promise<Consumer> {
  const [found] = await db.select().from(consumer).where(eq(consumer.id, consumerId));
  if (!found || !found.enabled) {
    throw httpErrors.unauthorized('Authentication required');
  }
  if (
    found.email !== null ||
    found.passwordHash !== null ||
    found.keySelector === null ||
    found.keyVerifierHash === null
  ) {
    throw httpErrors.conflict('Account is already identified');
  }
  const email = normalizeEmail(input.email);
  if (await findByEmail(db, email)) {
    throw emailTaken();
  }
  const passwordHash = await hashPassword(input.password);
  const now = new Date();
  try {
    const [updated] = await db
      .update(consumer)
      .set({
        name: input.name.trim(),
        email,
        passwordHash,
        keySelector: null,
        keyVerifierHash: null,
        version: found.version + 1,
        updatedAt: now,
      })
      .where(
        and(
          eq(consumer.id, found.id),
          eq(consumer.version, found.version),
          isNull(consumer.email),
          isNull(consumer.passwordHash),
        ),
      )
      .returning();
    if (!updated) {
      throw httpErrors.conflict('Account could not be upgraded; please try again');
    }
    return updated;
  } catch (error) {
    if (isUniqueViolation(error, 'consumer_email_unique')) {
      throw emailTaken();
    }
    throw error;
  }
}
