import { describe, expect, it } from 'vitest';

import { cpfOf } from '../../../src/adapters/security/govbr';

describe('cpfOf', () => {
  it('reads the configured claim, whatever its formatting', () => {
    expect(cpfOf({ subject: 'opaque', claims: { cpf: '123.456.789-01' } }, 'cpf')).toBe(
      '12345678901',
    );
  });

  it('falls back to the subject, which Gov.br sets to the CPF', () => {
    expect(cpfOf({ subject: '12345678901', claims: {} }, 'cpf')).toBe('12345678901');
  });

  it('never matches on email, which the citizen asserts themselves', () => {
    expect(
      cpfOf({ subject: 'opaque', claims: { email: '12345678901@example.com' } }, 'cpf'),
    ).toBeNull();
  });

  it('rejects anything that is not eleven digits', () => {
    expect(cpfOf({ subject: 'opaque', claims: { cpf: '1234' } }, 'cpf')).toBeNull();
  });
});
