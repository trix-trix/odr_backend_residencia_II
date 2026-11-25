import { describe, expect, it } from 'vitest';

import {
  generateAccessKey,
  hashVerifier,
  parseAccessKey,
  presentAccessKey,
  verifierMatches,
} from '../../../src/modules/auth/access-key';

describe('access keys', () => {
  it('generates distinct 8-digit numeric codes', () => {
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 200; attempt++) {
      const key = generateAccessKey();
      const presented = presentAccessKey(key);
      expect(presented).toMatch(/^\d{8}$/);
      expect(presented).toBe(key.verifier);
      seen.add(presented);
    }
    expect(seen.size).toBe(200);
  });

  it('derives selector and verifier hashes that do not store the code in the clear and fit the columns', () => {
    const key = generateAccessKey();
    const presented = presentAccessKey(key);
    const stored = hashVerifier(key.verifier);

    expect(key.selector).not.toBe(presented);
    expect(stored).not.toBe(presented);
    expect(key.selector).not.toBe(stored);
    expect(presented).not.toContain(key.selector);
    expect(presented).not.toContain(stored);
    expect(stored.length).toBeLessThanOrEqual(64);
    expect(key.selector.length).toBeLessThanOrEqual(32);
  });

  it('match only the exact verifier', () => {
    const key = generateAccessKey();
    const stored = hashVerifier(key.verifier);

    expect(verifierMatches(key.verifier, stored)).toBe(true);
    expect(verifierMatches(key.verifier, null)).toBe(false);
    expect(verifierMatches('wrong', stored)).toBe(false);
    const wrongCode = key.verifier === '00000000' ? '00000001' : '00000000';
    expect(verifierMatches(wrongCode, stored)).toBe(false);
  });

  it('parse formatted 8-digit codes back and reject anything malformed', () => {
    const key = generateAccessKey();
    const code = presentAccessKey(key);
    expect(parseAccessKey(code)).toStrictEqual(key);
    expect(parseAccessKey(` ${code} `)).toStrictEqual(key);
    expect(parseAccessKey(`${code.slice(0, 4)}-${code.slice(4)}`)).toStrictEqual(key);
    expect(parseAccessKey(`${code.slice(0, 4)} ${code.slice(4)}`)).toStrictEqual(key);

    for (const malformed of [
      '1234567',
      '123456789',
      '-12345678',
      '12345678-',
      '1234abcd',
      '1234.5678',
      '',
      '   ',
      null,
      undefined,
    ]) {
      expect(parseAccessKey(malformed)).toBeNull();
    }
  });
});
