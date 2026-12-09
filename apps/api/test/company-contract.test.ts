import {
  CompanySignupRequest,
  CompanySlug,
  HexColor,
  LogoUrl,
  UpdateCompanyBrandingRequest,
  isValidCnpj,
  isValidCpf,
} from '@residencia/contracts';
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
      admin: { name: 'Ana', cpf: '529.982.247-25', password: 'senha-forte-123' },
    });
    expect(parsed).toMatchObject({
      legalName: 'Acme Ltda',
      cpfCnpj: '11222333000181',
      admin: { cpf: '52998224725' },
    });
  });

  it('accepts six-digit hex colors, lowercased, and refuses the rest', () => {
    expect(HexColor.parse(' #1A2b3c ')).toBe('#1a2b3c');
    for (const color of ['#fff', 'red', '#gggggg', '1a2b3c', '#1a2b3c4d']) {
      expect(HexColor.safeParse(color).success, color).toBe(false);
    }
  });

  it('accepts only http and https logo addresses of up to 500 characters', () => {
    expect(LogoUrl.parse('https://cdn.example.com/logo.png')).toBe(
      'https://cdn.example.com/logo.png',
    );
    expect(LogoUrl.parse(' HTTPS://cdn.example.com/logo.png ')).toBe(
      'https://cdn.example.com/logo.png',
    );
    expect(LogoUrl.parse('HTTP://example.com/logo.svg')).toBe('http://example.com/logo.svg');
    expect(LogoUrl.safeParse('http://example.com/logo.svg').success).toBe(true);
    for (const url of [
      'javascript:alert(1)',
      'data:image/png;base64,aaa',
      'file:///etc/passwd',
      'http:example.com',
      'https:example.com/logo.png',
      'not a url',
      `https://example.com/${'a'.repeat(500)}`,
    ]) {
      expect(LogoUrl.safeParse(url).success, url.slice(0, 40)).toBe(false);
    }
  });

  it('takes a partial branding update, with null clearing a field, and refuses an empty one', () => {
    expect(UpdateCompanyBrandingRequest.safeParse({}).success).toBe(false);
    expect(UpdateCompanyBrandingRequest.parse({ primaryColor: '#ABCDEF' })).toStrictEqual({
      primaryColor: '#abcdef',
    });
    expect(
      UpdateCompanyBrandingRequest.parse({ logoUrl: null, termsOfUse: '  Termos  ' }),
    ).toStrictEqual({ logoUrl: null, termsOfUse: 'Termos' });
    expect(UpdateCompanyBrandingRequest.safeParse({ secondaryColor: 'blue' }).success).toBe(false);
    expect(
      UpdateCompanyBrandingRequest.safeParse({ supportChannels: 'x'.repeat(2001) }).success,
    ).toBe(false);
  });
});
