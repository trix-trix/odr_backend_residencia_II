import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import type { PasswordHasher } from '../../core/ports/password-hasher';

const derive = promisify(argon2);

const ALGORITHM = 'argon2id';
const VERSION = 19;
const SALT_BYTES = 16;
const TAG_BYTES = 32;

export interface Argon2Cost {
  /** Memory per hash, in KiB. */
  readonly memory: number;
  /** Passes over that memory. */
  readonly passes: number;
  readonly parallelism: number;
}

/** OWASP's minimum for Argon2id: 19 MiB, two passes, one lane. */
export const DEFAULT_ARGON2_COST: Argon2Cost = { memory: 19_456, passes: 2, parallelism: 1 };

/** PHC base64: the standard alphabet without padding. */
const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

/**
 * Argon2id, through Node's built-in `crypto.argon2` (Node 24.7 and later), so
 * no native package is needed. Memory-hard: every guess costs memory as well as
 * time, which is what makes GPU and ASIC cracking expensive, where PBKDF2 only
 * costs repetitions.
 *
 * Hashes use the PHC string format other Argon2 implementations read:
 * `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`. The cost travels with each
 * hash, so raising it later leaves stored hashes verifiable. Derivation runs
 * on libuv's thread pool and never blocks the event loop.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  private dummy: Promise<string> | undefined;

  constructor(private readonly cost: Argon2Cost = DEFAULT_ARGON2_COST) {}

  async hash(password: string): Promise<string> {
    const nonce = randomBytes(SALT_BYTES);
    const { memory, passes, parallelism } = this.cost;
    const tag = await derive(ALGORITHM, {
      message: password,
      nonce,
      memory,
      passes,
      parallelism,
      tagLength: TAG_BYTES,
    });
    return `$${ALGORITHM}$v=${VERSION}$m=${memory},t=${passes},p=${parallelism}$${encode(nonce)}$${encode(tag)}`;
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
    const parsed = parse(stored);
    if (!parsed) {
      return false;
    }
    const tag = await derive(ALGORITHM, {
      message: password,
      nonce: parsed.salt,
      memory: parsed.memory,
      passes: parsed.passes,
      parallelism: parsed.parallelism,
      tagLength: parsed.tag.length,
    });
    return timingSafeEqual(tag, parsed.tag);
  }
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

function parse(stored: string) {
  const match = PHC.exec(stored);
  if (!match) {
    return null;
  }
  const [, memory, passes, parallelism, salt, tag] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const parsed = {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    salt: Buffer.from(salt, 'base64'),
    tag: Buffer.from(tag, 'base64'),
  };
  // Argon2's own minimums. A value outside them would make derivation throw,
  // and a malformed stored hash must read as a mismatch, not a server error.
  const valid =
    parsed.parallelism >= 1 &&
    parsed.passes >= 1 &&
    parsed.memory >= 8 * parsed.parallelism &&
    parsed.salt.length >= 8 &&
    parsed.tag.length >= 4;
  return valid ? parsed : null;
}
