import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

const SEPARATOR = '.';
const SELECTOR_BYTES = 9;
const VERIFIER_BYTES = 32;

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('base64url');
}

/**
 * The credential an anonymous consumer signs in with, presented as
 * `selector.verifier`.
 *
 * Split because the stored form must be hashed and still be findable: a
 * per-row salted hash cannot be looked up without scanning the table. The
 * selector is stored in the clear and indexed; only the verifier is hashed.
 *
 * The verifier carries 256 random bits, so there is no offline guessing attack
 * for a slow KDF to defend against. A single SHA-256 is the right cost here;
 * Argon2 exists for low-entropy passwords a person chose.
 *
 * There is no recovery: a consumer who loses this key loses access to their
 * chamados, because no contact detail is attached to reset it.
 */
export class AccessKey {
  private constructor(
    readonly selector: string,
    readonly verifier: string,
  ) {}

  /** Mints a new key. The caller must show it once and keep only the hash. */
  static generate(): AccessKey {
    return new AccessKey(
      randomBytes(SELECTOR_BYTES).toString('base64url'),
      randomBytes(VERIFIER_BYTES).toString('base64url'),
    );
  }

  static of(selector: string, verifier: string): AccessKey {
    if (selector.trim() === '' || verifier.trim() === '') {
      throw new Error('Access key halves must both be present');
    }
    return new AccessKey(selector, verifier);
  }

  /**
   * Parses a presented key. Returns null for anything malformed, so a caller
   * cannot accidentally treat a partial key as a valid selector.
   */
  static parse(presented: string | null | undefined): AccessKey | null {
    if (!presented) {
      return null;
    }
    const parts = presented.split(SEPARATOR);
    if (parts.length !== 2) {
      return null;
    }
    const [selector, verifier] = parts as [string, string];
    if (selector.trim() === '' || verifier.trim() === '') {
      return null;
    }
    return new AccessKey(selector, verifier);
  }

  /** The single string handed to the consumer. */
  get presented(): string {
    return this.selector + SEPARATOR + this.verifier;
  }

  /** The value stored in `consumer.key_verifier_hash`. */
  get verifierHash(): string {
    return sha256(this.verifier);
  }

  /**
   * Compares against a stored hash in constant time, so a mismatch reveals
   * nothing about how much of the verifier was right.
   */
  matches(storedVerifierHash: string | null | undefined): boolean {
    if (!storedVerifierHash) {
      return false;
    }
    const presented = Buffer.from(this.verifierHash, 'utf8');
    const stored = Buffer.from(storedVerifierHash, 'utf8');
    return presented.length === stored.length && timingSafeEqual(presented, stored);
  }
}
