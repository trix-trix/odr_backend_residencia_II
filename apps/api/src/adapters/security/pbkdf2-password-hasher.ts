import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import type { PasswordHasher } from '../../core/ports/password-hasher';

const derive = promisify(pbkdf2);

const PREFIX = 'pbkdf2-sha256';
const DIGEST = 'sha256';
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/** Spring Security's PBKDF2 default, which these hashes replaced. */
const DEFAULT_ITERATIONS = 310_000;

/**
 * Salted PBKDF2-HMAC-SHA256, stored as `pbkdf2-sha256$<iterations>$<salt>$<hash>`
 * with base64 salt and hash. The iteration count travels with each hash, so it
 * can be raised later without invalidating the ones already stored.
 *
 * Derivation runs on libuv's thread pool, so a login does not block the event
 * loop for the tenth of a second it is meant to cost.
 */
export class Pbkdf2PasswordHasher implements PasswordHasher {
  private dummy: Promise<string> | undefined;

  constructor(private readonly iterations = DEFAULT_ITERATIONS) {}

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await derive(password, salt, this.iterations, KEY_BYTES, DIGEST);
    return [PREFIX, this.iterations, salt.toString('base64'), key.toString('base64')].join('$');
  }

  async verify(password: string, stored: string | null): Promise<boolean> {
    if (stored === null) {
      // Spend the same work on an account that does not exist.
      this.dummy ??= this.hash('not a password anyone holds');
      await this.compare(password, await this.dummy);
      return false;
    }
    return this.compare(password, stored);
  }

  private async compare(password: string, stored: string): Promise<boolean> {
    const [prefix, iterations, salt, expected] = stored.split('$');
    if (prefix !== PREFIX || !iterations || !salt || !expected) {
      return false;
    }
    const expectedKey = Buffer.from(expected, 'base64');
    const key = await derive(
      password,
      Buffer.from(salt, 'base64'),
      Number(iterations),
      expectedKey.length,
      DIGEST,
    );
    return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
  }
}
