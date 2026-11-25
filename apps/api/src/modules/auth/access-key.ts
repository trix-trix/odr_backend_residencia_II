import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

// An anonymous consumer's credential, shown once as an 8-digit numeric OTP.
// Neither the indexed selector nor the verifier hash stores the digits in the
// clear: both are SHA-256 digests under distinct domain prefixes, and the table
// lookup remains O(1). Because an 8-digit code has 10^8 possibilities,
// POST /api/auth/key is protected by per-IP rate limiting. A lost key cannot be
// recovered.

const ACCESS_KEY_LENGTH = 8;
const ACCESS_KEY_MAX = 10 ** ACCESS_KEY_LENGTH;
const ACCESS_KEY_PATTERN = /^\d{8}$/;

const selectorForCode = (code: string) =>
  createHash('sha256')
    .update(`access-key-selector:${code}`, 'utf8')
    .digest('base64url')
    .slice(0, 32);

export interface AccessKey {
  readonly selector: string;
  readonly verifier: string;
}

export const generateAccessKey = (): AccessKey => {
  const code = randomInt(0, ACCESS_KEY_MAX).toString().padStart(ACCESS_KEY_LENGTH, '0');
  return {
    selector: selectorForCode(code),
    verifier: code,
  };
};

export const presentAccessKey = (key: AccessKey) => key.verifier;

/** Null for anything malformed, so invalid input is never treated as a selector. */
export function parseAccessKey(presented: string | null | undefined): AccessKey | null {
  const trimmed = presented?.trim();
  if (!trimmed) {
    return null;
  }
  const digits = trimmed.replace(/(?<=\d)[\s-]+(?=\d)/g, '');
  if (!ACCESS_KEY_PATTERN.test(digits)) {
    return null;
  }
  return { selector: selectorForCode(digits), verifier: digits };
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
