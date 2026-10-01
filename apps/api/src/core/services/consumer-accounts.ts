import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';

import { type Database, isUniqueViolation } from '../../db/client';
import { type Consumer, consumer } from '../../db/schema';
import { AccessKey } from '../domain/access-key';
import {
  accessKeyColumns,
  hasPasswordCredential,
  matchesAccessKey,
  normalizeEmail,
} from '../domain/consumer';
import { AccountConflictError, InvalidCredentialsError } from '../errors';
import type { PasswordHasher } from '../ports/password-hasher';

/**
 * A freshly created anonymous consumer and the key that reaches it. The key
 * exists in plaintext only here, on the way to the one response that shows it.
 */
export interface AnonymousRegistration {
  readonly consumer: Consumer;
  readonly key: AccessKey;
}

/** Creating consumers and checking the credentials they sign in with. */
export class ConsumerAccounts {
  constructor(
    private readonly db: Database,
    private readonly passwords: PasswordHasher,
  ) {}

  /** Creates an identified consumer who signs in with email and password. */
  async register(name: string, email: string, password: string): Promise<Consumer> {
    const normalizedEmail = normalizeEmail(email);
    if (await this.findByEmail(normalizedEmail)) {
      throw new AccountConflictError();
    }
    return this.insert({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: await this.passwords.hash(password),
    });
  }

  /**
   * Creates a consumer carrying no identifying detail at all. The returned key
   * is the only copy: only its hash is stored, so it must be shown in the
   * response that triggered this and cannot be reissued afterwards.
   */
  async registerAnonymous(): Promise<AnonymousRegistration> {
    const key = AccessKey.generate();
    return { consumer: await this.insert(accessKeyColumns(key)), key };
  }

  /**
   * Resolves an email and password. An unknown email, a wrong password and a
   * disabled account fail identically, and take as long as each other.
   */
  async authenticateWithPassword(email: string, password: string): Promise<Consumer> {
    const found = await this.findByEmail(normalizeEmail(email));
    const candidate = found && hasPasswordCredential(found) ? found : null;
    const matches = await this.passwords.verify(password, candidate?.passwordHash ?? null);
    if (!candidate || !matches || !candidate.enabled) {
      throw new InvalidCredentialsError();
    }
    return candidate;
  }

  /**
   * Resolves a presented access key. A malformed key, an unknown selector and
   * a wrong verifier fail identically, so nothing reveals which keys exist.
   */
  async authenticateWithKey(presented: string): Promise<Consumer> {
    const key = AccessKey.parse(presented);
    const [found] = key
      ? await this.db.select().from(consumer).where(eq(consumer.keySelector, key.selector))
      : [];
    if (!key || !found || !matchesAccessKey(found, key) || !found.enabled) {
      throw new InvalidCredentialsError();
    }
    return found;
  }

  private async findByEmail(email: string): Promise<Consumer | undefined> {
    const [found] = await this.db.select().from(consumer).where(eq(consumer.email, email));
    return found;
  }

  private async insert(values: Partial<typeof consumer.$inferInsert>): Promise<Consumer> {
    const now = new Date();
    try {
      const [created] = await this.db
        .insert(consumer)
        .values({
          id: randomUUID(),
          version: 0,
          enabled: true,
          createdAt: now,
          updatedAt: now,
          ...values,
        })
        .returning();
      if (!created) {
        throw new Error('The consumer insert returned no row');
      }
      return created;
    } catch (error) {
      // The constraint also settles concurrent registrations of one email.
      if (isUniqueViolation(error, 'consumer_email_unique')) {
        throw new AccountConflictError();
      }
      throw error;
    }
  }
}
