import { describe, expect, it } from 'vitest';

import { Pbkdf2PasswordHasher } from '../../../src/adapters/security/pbkdf2-password-hasher';

describe('Pbkdf2PasswordHasher', () => {
  const hasher = new Pbkdf2PasswordHasher(1_000);

  it('salts every hash and verifies only the right password', async () => {
    const first = await hasher.hash('a-long-test-password');
    const second = await hasher.hash('a-long-test-password');

    expect(first).not.toBe(second);
    expect(first).not.toContain('a-long-test-password');
    expect(first).toMatch(/^pbkdf2-sha256\$1000\$/);
    expect(await hasher.verify('a-long-test-password', first)).toBe(true);
    expect(await hasher.verify('wrong-password', first)).toBe(false);
  });

  it('keeps verifying hashes made with another iteration count', async () => {
    const older = await new Pbkdf2PasswordHasher(500).hash('a-long-test-password');

    expect(await hasher.verify('a-long-test-password', older)).toBe(true);
  });

  it('answers false for a missing or foreign hash', async () => {
    expect(await hasher.verify('anything', null)).toBe(false);
    expect(await hasher.verify('anything', '{bcrypt}$2a$10$abc')).toBe(false);
  });

  it('defaults to the cost Spring Security used', async () => {
    expect(await new Pbkdf2PasswordHasher().hash('x')).toMatch(/^pbkdf2-sha256\$310000\$/);
  });
});
