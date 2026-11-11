import { describe, expect, it } from 'vitest';

import {
  generateAccessKey,
  hashVerifier,
  parseAccessKey,
  presentAccessKey,
  verifierMatches,
} from '../../../src/modules/auth/access-key';

describe('access keys', () => {
  it('are distinct and carry both halves', () => {
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 200; attempt++) {
      const key = generateAccessKey();
      expect(presentAccessKey(key)).toBe(`${key.selector}.${key.verifier}`);
      seen.add(presentAccessKey(key));
    }
    expect(seen.size).toBe(200);
  });

  it('store a hash that is not the key and fits the columns', () => {
    const key = generateAccessKey();
    const stored = hashVerifier(key.verifier);

    expect(stored).not.toBe(key.verifier);
    expect(presentAccessKey(key)).not.toContain(stored);
    expect(stored.length).toBeLessThanOrEqual(64);
    expect(key.selector.length).toBeLessThanOrEqual(32);
  });

  it('match only the exact verifier', () => {
    const key = generateAccessKey();
    const stored = hashVerifier(key.verifier);

    expect(verifierMatches(key.verifier, stored)).toBe(true);
    expect(verifierMatches(key.verifier, null)).toBe(false);
    expect(verifierMatches('wrong', stored)).toBe(false);
    expect(verifierMatches(generateAccessKey().verifier, stored)).toBe(false);
  });

  it('parse back, and reject anything partial', () => {
    const key = generateAccessKey();
    expect(parseAccessKey(presentAccessKey(key))).toStrictEqual(key);
    for (const malformed of [
      'selector-only',
      '.verifier',
      'selector.',
      'a.b.c',
      '',
      null,
      undefined,
    ]) {
      expect(parseAccessKey(malformed)).toBeNull();
    }
  });
});
