import { describe, expect, it } from 'vitest';

import { Argon2PasswordHasher } from '../../../src/adapters/security/argon2-password-hasher';

describe('Argon2PasswordHasher', () => {
  // Cheap enough for a unit test; the cost is recorded in each hash either way.
  const hasher = new Argon2PasswordHasher({ memory: 1_024, passes: 1, parallelism: 1 });

  it('salts every hash and verifies only the right password', async () => {
    const first = await hasher.hash('a-long-test-password');
    const second = await hasher.hash('a-long-test-password');

    expect(first).not.toBe(second);
    expect(first).not.toContain('a-long-test-password');
    expect(first).toMatch(
      /^\$argon2id\$v=19\$m=1024,t=1,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/,
    );
    expect(await hasher.verify('a-long-test-password', first)).toBe(true);
    expect(await hasher.verify('wrong-password', first)).toBe(false);
  });

  it('keeps verifying hashes made at another cost', async () => {
    const older = await new Argon2PasswordHasher({ memory: 512, passes: 2, parallelism: 1 }).hash(
      'a-long-test-password',
    );

    expect(await hasher.verify('a-long-test-password', older)).toBe(true);
  });

  it('verifies a hash another Argon2 implementation produced', async () => {
    // Produced by hash-wasm, an independent WebAssembly build of the reference
    // implementation, for "password" with salt "somesalt" (m=64, t=2, p=1).
    const reference =
      '$argon2id$v=19$m=64,t=2,p=1$c29tZXNhbHQ$FqGkmHNGCd0BRW2kBt6fPZ2pPmyGwwChL8FGUhTOSSI';

    expect(await hasher.verify('password', reference)).toBe(true);
    expect(await hasher.verify('Password', reference)).toBe(false);
  });

  it('answers false for a missing or foreign hash', async () => {
    expect(await hasher.verify('anything', null)).toBe(false);
    expect(await hasher.verify('anything', 'pbkdf2-sha256$310000$a$b')).toBe(false);
    expect(await hasher.verify('anything', '$argon2i$v=19$m=64,t=2,p=1$c29tZXNhbHQ$aGFzaA')).toBe(
      false,
    );
  });

  it('treats a stored hash with impossible parameters as a mismatch, not an error', async () => {
    // Salt shorter than eight bytes, and no memory at all.
    expect(await hasher.verify('x', '$argon2id$v=19$m=64,t=2,p=1$c2FsdA$aGFzaGhhc2g')).toBe(false);
    expect(await hasher.verify('x', '$argon2id$v=19$m=0,t=2,p=1$c29tZXNhbHQ$aGFzaGhhc2g')).toBe(
      false,
    );
  });

  it('defaults to the OWASP minimum', async () => {
    expect(await new Argon2PasswordHasher().hash('x')).toMatch(
      /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/,
    );
  });
});
