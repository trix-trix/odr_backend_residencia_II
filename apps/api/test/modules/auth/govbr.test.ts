import { describe, expect, it } from 'vitest';

import { cpfOf } from '../../../src/modules/auth/govbr';
import { normalizeCpf } from '../../../src/modules/auth/staff';

describe('Gov.br identities', () => {
  it('read the CPF from the configured claim, whatever its formatting', () => {
    expect(cpfOf({ subject: 'opaque', claims: { cpf: '123.456.789-01' } }, 'cpf')).toBe(
      '12345678901',
    );
  });

  it('fall back to the subject, which Gov.br sets to the CPF', () => {
    expect(cpfOf({ subject: '12345678901', claims: {} }, 'cpf')).toBe('12345678901');
  });

  it('never match on the self-asserted email', () => {
    expect(
      cpfOf({ subject: 'opaque', claims: { email: '12345678901@example.com' } }, 'cpf'),
    ).toBeNull();
  });

  it('accept only eleven digits', () => {
    expect(normalizeCpf('1234')).toBeNull();
    expect(normalizeCpf(null)).toBeNull();
    expect(normalizeCpf('529.982.247-25')).toBe('52998224725');
  });
});
