import { describe, expect, it } from 'vitest';

import { AccessKey } from '../../../src/core/domain/access-key';
import {
  accessKeyColumns,
  hasKeyCredential,
  hasPasswordCredential,
  isAnonymous,
  matchesAccessKey,
} from '../../../src/core/domain/consumer';

const blank = {
  name: null,
  cpf: null,
  email: null,
  passwordHash: null,
  keySelector: null,
  keyVerifierHash: null,
};

describe('AccessKey', () => {
  it('generates distinct keys carrying both halves', () => {
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 200; attempt++) {
      const key = AccessKey.generate();
      expect(key.selector).not.toBe('');
      expect(key.verifier).not.toBe('');
      expect(key.presented).toBe(`${key.selector}.${key.verifier}`);
      expect(seen.has(key.presented)).toBe(false);
      seen.add(key.presented);
    }
  });

  it('stores a hash that is not the key', () => {
    const key = AccessKey.generate();

    // What is persisted must not reveal what was handed out.
    expect(key.verifierHash).not.toBe(key.verifier);
    expect(key.presented).not.toContain(key.verifierHash);
    // The same verifier always hashes the same way, or lookup could not work.
    expect(key.verifierHash).toBe(AccessKey.of(key.selector, key.verifier).verifierHash);
    // It fits consumer.key_verifier_hash.
    expect(key.verifierHash.length).toBeLessThanOrEqual(64);
    expect(key.selector.length).toBeLessThanOrEqual(32);
  });

  it('accepts only the exact verifier', () => {
    const key = AccessKey.generate();
    const stored = key.verifierHash;

    expect(key.matches(stored)).toBe(true);
    expect(key.matches(null)).toBe(false);
    expect(key.matches('')).toBe(false);
    expect(AccessKey.of(key.selector, 'wrong').matches(stored)).toBe(false);
    // A key sharing the selector but not the verifier must not pass.
    expect(AccessKey.of(key.selector, AccessKey.generate().verifier).matches(stored)).toBe(false);
  });

  it('round-trips through the presented form', () => {
    const key = AccessKey.generate();
    expect(AccessKey.parse(key.presented)).toStrictEqual(key);
  });

  it('rejects malformed keys rather than partially accepting them', () => {
    // A bare selector must never be treated as a usable key.
    for (const malformed of [
      'selector-only',
      '.verifier',
      'selector.',
      'a.b.c',
      '',
      null,
      undefined,
    ]) {
      expect(AccessKey.parse(malformed)).toBeNull();
    }
  });

  it('lets a consumer store only the hash and compare both halves', () => {
    const key = AccessKey.generate();
    const consumer = { ...blank, ...accessKeyColumns(key) };

    expect(hasKeyCredential(consumer)).toBe(true);
    expect(consumer.keySelector).toBe(key.selector);
    expect(consumer.keyVerifierHash).toBe(key.verifierHash);
    expect(consumer.keyVerifierHash).not.toBe(key.verifier);

    expect(matchesAccessKey(consumer, key)).toBe(true);
    expect(matchesAccessKey(consumer, AccessKey.generate())).toBe(false);
    // The selector must match too, so a verifier alone is not enough.
    expect(matchesAccessKey(consumer, AccessKey.of('other', key.verifier))).toBe(false);
  });

  it('tells an anonymous consumer from an identified one', () => {
    const anonymous = { ...blank, ...accessKeyColumns(AccessKey.generate()) };
    expect(isAnonymous(anonymous)).toBe(true);
    expect(hasPasswordCredential(anonymous)).toBe(false);

    const identified = {
      ...blank,
      email: 'consumer@example.com',
      passwordHash: '$argon2id$v=19$m=64,t=2,p=1$c29tZXNhbHQ$aGFzaA',
    };
    expect(isAnonymous(identified)).toBe(false);
    expect(hasPasswordCredential(identified)).toBe(true);
    expect(hasKeyCredential(identified)).toBe(false);
  });
});
