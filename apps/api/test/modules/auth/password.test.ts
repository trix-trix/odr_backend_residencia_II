import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from '../../../src/modules/auth/password';

// Cheap enough for a unit test; the cost is recorded in each hash either way.
const cheap = { memory: 1_024, passes: 1, parallelism: 1 };

describe('passwords', () => {
  it('are salted and verify only the right password', async () => {
    const first = await hashPassword('a-long-test-password', cheap);
    const second = await hashPassword('a-long-test-password', cheap);

    expect(first).not.toBe(second);
    expect(first).toMatch(
      /^\$argon2id\$v=19\$m=1024,t=1,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(await verifyPassword('a-long-test-password', first)).toBe(true);
    expect(await verifyPassword('wrong-password', first)).toBe(false);
  });

  it('verify a hash from an independent implementation', async () => {
    // hash-wasm's PHC output for "password", salt "somesalt", m=64, t=2, p=1.
    const reference =
      '$argon2id$v=19$m=64,t=2,p=1$c29tZXNhbHQ$FqGkmHNGCd0BRW2kBt6fPZ2pPmyGwwChL8FGUhTOSSI';

    expect(await verifyPassword('password', reference)).toBe(true);
    expect(await verifyPassword('Password', reference)).toBe(false);
  });

  it('treat missing, foreign or impossible hashes as a mismatch', async () => {
    expect(await verifyPassword('x', null)).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2-sha256$310000$a$b')).toBe(false);
    expect(await verifyPassword('x', '$argon2id$v=19$m=64,t=2,p=1$c2FsdA$aGFzaGhhc2g')).toBe(false);
    expect(await verifyPassword('x', '$argon2id$v=19$m=0,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2g')).toBe(
      false,
    );
  });

  it('default to the OWASP minimum', async () => {
    expect(await hashPassword('x')).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });
});
