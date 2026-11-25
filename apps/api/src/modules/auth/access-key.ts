import { createHash, timingSafeEqual } from 'node:crypto';

import { generateTrackingCode, normalizeTrackingCode } from '../tickets/tracking-code';

// An anonymous consumer's single-code credential (`XXXX-XXXX-XXXX`, matching their ticket's
// tracking code once submitted). Neither the indexed selector nor the verifier hash stores the
// code in the clear: both are SHA-256 digests under distinct domain prefixes, keeping lookup O(1)
// (~59 bits from the 30-character alphabet, paired with per-IP rate limiting on POST /api/auth/key).
// A lost code cannot be recovered.

const selectorForCode = (code: string) =>
  createHash('sha256')
    .update(`access-key-selector:${code}`, 'utf8')
    .digest('base64url')
    .slice(0, 32);

export interface AccessKey {
  readonly selector: string;
  readonly verifier: string;
}

export function accessKeyForCode(code: string): AccessKey {
  const normalized = normalizeTrackingCode(code);
  if (!normalized) {
    throw new Error('Invalid tracking code format for access key');
  }
  return {
    selector: selectorForCode(normalized),
    verifier: normalized,
  };
}

export const generateAccessKey = (): AccessKey => accessKeyForCode(generateTrackingCode());

export const presentAccessKey = (key: AccessKey) => key.verifier;

/** Null for anything malformed, so invalid input is never treated as a selector. */
export function parseAccessKey(presented: string | null | undefined): AccessKey | null {
  const normalized = normalizeTrackingCode(presented);
  if (!normalized) {
    return null;
  }
  return { selector: selectorForCode(normalized), verifier: normalized };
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
