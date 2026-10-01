import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// Argon2id via Node's built-in crypto.argon2 (Node 24.7+), stored as a PHC
// string: $argon2id$v=19$m=…,t=…,p=…$salt$hash. The cost travels with each
// hash, so raising it later keeps old hashes verifiable.

const derive = promisify(argon2);

export interface Argon2Cost {
  /** KiB of memory per hash. */
  readonly memory: number;
  readonly passes: number;
  readonly parallelism: number;
}

/** OWASP's minimum for Argon2id. */
export const DEFAULT_COST: Argon2Cost = { memory: 19_456, passes: 2, parallelism: 1 };

const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

export async function hashPassword(password: string, cost = DEFAULT_COST): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive('argon2id', { message: password, nonce: salt, tagLength: 32, ...cost });
  return `$argon2id$v=19$m=${cost.memory},t=${cost.passes},p=${cost.parallelism}$${b64(salt)}$${b64(hash)}`;
}

let dummyHash: Promise<string> | undefined;

/**
 * With no stored hash it still spends a hash's worth of work, so an unknown
 * email takes as long to reject as a wrong password.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (stored === null) {
    dummyHash ??= hashPassword('not a password anyone holds');
    await compare(password, await dummyHash);
    return false;
  }
  return compare(password, stored);
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

async function compare(password: string, stored: string): Promise<boolean> {
  const match = PHC.exec(stored);
  if (!match) {
    return false;
  }
  const [memory, passes, parallelism] = match.slice(1, 4).map(Number) as [number, number, number];
  const salt = Buffer.from(match[4] ?? '', 'base64');
  const expected = Buffer.from(match[5] ?? '', 'base64');
  // Below Argon2's minimums derivation throws; a malformed hash is just a mismatch.
  if (
    parallelism < 1 ||
    passes < 1 ||
    memory < 8 * parallelism ||
    salt.length < 8 ||
    expected.length < 4
  ) {
    return false;
  }
  const hash = await derive('argon2id', {
    message: password,
    nonce: salt,
    memory,
    passes,
    parallelism,
    tagLength: expected.length,
  });
  return timingSafeEqual(hash, expected);
}
