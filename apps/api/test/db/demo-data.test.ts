import { isValidCnpj, isValidCpf } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import { DEMO_COMPANY, DEMO_STAFF } from '../../src/db/demo-data';

describe('demo data', () => {
  it('uses a valid CNPJ and valid, distinct CPFs', () => {
    expect(isValidCnpj(DEMO_COMPANY.cpfCnpj)).toBe(true);
    expect(DEMO_STAFF.every((member) => isValidCpf(member.cpf))).toBe(true);
    expect(new Set(DEMO_STAFF.map((member) => member.cpf)).size).toBe(DEMO_STAFF.length);
  });
});
