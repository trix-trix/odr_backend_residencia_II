import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

// An anonymous consumer's credential, shown once as `selector.verifier`. The
// selector is stored in the clear so it can be looked up; only a SHA-256 of
// the verifier is stored. The verifier is 256 random bits, so a slow KDF would
// add cost without adding protection. A lost key cannot be recovered.

export interface AccessKey {
  readonly selector: string;
  readonly verifier: string;
}

export const generateAccessKey = (): AccessKey => ({
  selector: randomBytes(9).toString('base64url'),
  verifier: randomBytes(32).toString('base64url'),
});

export const presentAccessKey = (key: AccessKey) => `${key.selector}.${key.verifier}`;

/** Null for anything malformed, so a partial key is never treated as a selector. */
export function parseAccessKey(presented: string | null | undefined): AccessKey | null {
  const parts = presented?.split('.') ?? [];
  if (parts.length !== 2 || !parts[0]?.trim() || !parts[1]?.trim()) {
    return null;
  }
  return { selector: parts[0], verifier: parts[1] };
}

export const hashVerifier = (verifier: string) =>
  createHash('sha256').update(verifier, 'utf8').digest('base64url');

export function verifierMatches(verifier: string, storedHash: string | null): boolean {
  if (!storedHash) {
    return false;
  }
  const presented = Buffer.from(hashVerifier(verifier));
  const stored = Buffer.from(storedHash);
  return presented.length === stored.length && timingSafeEqual(presented, stored);
}
