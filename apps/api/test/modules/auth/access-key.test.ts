import { describe, expect, it } from 'vitest';

import {
  accessKeyForCode,
  generateAccessKey,
  hashVerifier,
  parseAccessKey,
  presentAccessKey,
  verifierMatches,
} from '../../../src/modules/auth/access-key';

describe('access keys', () => {
  it('generates distinct tracking-code-shaped access keys', () => {
    const seen = new Set<string>();
    for (let attempt = 0; attempt < 200; attempt++) {
      const key = generateAccessKey();
      const presented = presentAccessKey(key);
      expect(presented).toMatch(
        /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}(-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}){2}$/,
      );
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
    const key = accessKeyForCode('K7QM-4TXP-92HD');
    const stored = hashVerifier(key.verifier);

    expect(verifierMatches(key.verifier, stored)).toBe(true);
    expect(verifierMatches(key.verifier, null)).toBe(false);
    expect(verifierMatches('wrong', stored)).toBe(false);
    expect(verifierMatches('M3WJ-8RTC-45AB', stored)).toBe(false);
  });

  it('parse formatted tracking codes back and reject anything malformed', () => {
    const key = generateAccessKey();
    const code = presentAccessKey(key);
    const compact = code.replaceAll('-', '');
    expect(parseAccessKey(code)).toStrictEqual(key);
    expect(parseAccessKey(` ${code.toLowerCase()} `)).toStrictEqual(key);
    expect(parseAccessKey(compact.toLowerCase())).toStrictEqual(key);
    expect(
      parseAccessKey(`${compact.slice(0, 4)} ${compact.slice(4, 8)} ${compact.slice(8)}`),
    ).toStrictEqual(key);

    for (const malformed of [
      'K7QM-4TXP',
      'K7QM-4TXP-92HD-XXXX',
      '-K7QM-4TXP-92HD',
      'K7QM-4TXP-92HD-',
      'K7QM-4TXP-92H0',
      'K7QM-4TXP-92HI',
      'K7QM.4TXP.92HD',
      '',
      '   ',
      null,
      undefined,
    ]) {
      expect(parseAccessKey(malformed)).toBeNull();
    }
  });
});
