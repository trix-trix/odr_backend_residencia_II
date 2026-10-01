import { randomUUID } from 'node:crypto';

import { httpErrors } from '@fastify/sensible';
import { eq } from 'drizzle-orm';

import { type Database, isUniqueViolation } from '../../db';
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

async function insertConsumer(db: Database, values: Partial<typeof consumer.$inferInsert>) {
  const now = new Date();
  try {
    const [created] = await db
      .insert(consumer)
      .values({ id: randomUUID(), version: 0, createdAt: now, updatedAt: now, ...values })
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

async function findByEmail(db: Database, email: string) {
  const [found] = await db.select().from(consumer).where(eq(consumer.email, email));
  return found;
}

/** Public registration only ever creates a consumer, and does not sign in. */
export async function registerConsumer(
  db: Database,
  input: { name: string; email: string; password: string },
): Promise<Consumer> {
  const email = normalizeEmail(input.email);
  if (await findByEmail(db, email)) {
    throw emailTaken();
  }
  return insertConsumer(db, {
    name: input.name.trim(),
    email,
    passwordHash: await hashPassword(input.password),
  });
}

/** The returned key is the only copy; only its hash is stored. */
export async function registerAnonymous(
  db: Database,
): Promise<{ consumer: Consumer; key: AccessKey }> {
  const key = generateAccessKey();
  const created = await insertConsumer(db, {
    keySelector: key.selector,
    keyVerifierHash: hashVerifier(key.verifier),
  });
  return { consumer: created, key };
}

export async function loginWithPassword(db: Database, email: string, password: string) {
  const found = await findByEmail(db, normalizeEmail(email));
  const matches = await verifyPassword(password, found?.passwordHash ?? null);
  if (!found || !matches || !found.enabled) {
    throw invalidCredentials();
  }
  return found;
}

export async function loginWithKey(db: Database, presented: string) {
  const key = parseAccessKey(presented);
  const [found] = key
    ? await db.select().from(consumer).where(eq(consumer.keySelector, key.selector))
    : [];
  if (!key || !found?.enabled || !verifierMatches(key.verifier, found.keyVerifierHash)) {
    throw invalidCredentials();
  }
  return found;
}
