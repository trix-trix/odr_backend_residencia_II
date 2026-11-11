import { CompanySignupRequest, CompanySlug, isValidCnpj, isValidCpf } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

describe('company contract', () => {
  it('checks CPF and CNPJ digits, formatted or not, and refuses repeated digits', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('52998224725')).toBe(true);
    expect(isValidCpf('52998224726')).toBe(false);
    expect(isValidCpf('11111111111')).toBe(false);
    expect(isValidCpf('1234')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11222333000182')).toBe(false);
    expect(isValidCnpj('00000000000000')).toBe(false);
    expect(isValidCnpj('52998224725')).toBe(false);
  });

  it('accepts lowercase slugs of 3 to 40 characters and refuses the rest', () => {
    for (const slug of ['acme', 'a-b', 'loja-do-ze-2', 'a'.repeat(40)]) {
      expect(CompanySlug.safeParse(slug).success, slug).toBe(true);
    }
    for (const slug of [
      'ab',
      'a'.repeat(41),
      'Acme',
      '-acme',
      'acme-',
      'ac me',
      'acme.com',
      'www',
    ]) {
      expect(CompanySlug.safeParse(slug).success, slug).toBe(false);
    }
  });

  it('normalizes the signup documents to digits', () => {
    const parsed = CompanySignupRequest.parse({
      slug: 'acme',
      legalName: ' Acme Ltda ',
      tradeName: 'Acme',
      cpfCnpj: '11.222.333/0001-81',
      admin: { name: 'Ana', cpf: '529.982.247-25' },
    });
    expect(parsed).toMatchObject({
      legalName: 'Acme Ltda',
      cpfCnpj: '11222333000181',
      admin: { cpf: '52998224725' },
    });
  });
});
