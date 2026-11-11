import { afterEach, expect, it, vi } from 'vitest';

import {
  companyBasepath,
  companyFromPath,
  companyPath,
  govbrLoginUrl,
  selectedCompany,
} from './company';

afterEach(() => vi.unstubAllGlobals());

it('reads the company from the first segment after /e/', () => {
  expect(companyFromPath('/e/acme/reclamacoes/nova')).toBe('acme');
  expect(companyFromPath('/e/acme')).toBe('acme');
  expect(companyFromPath('/e/acme/')).toBe('acme');
});

it('rejects paths without a valid company', () => {
  expect(companyFromPath('/')).toBeNull();
  expect(companyFromPath('/e/')).toBeNull();
  expect(companyFromPath('/e')).toBeNull();
  expect(companyFromPath('/reclamacoes/nova')).toBeNull();
  expect(companyFromPath('/e/AB/')).toBeNull();
  expect(companyFromPath('/e/..%2Fx/')).toBeNull();
  expect(companyFromPath('/x/e/acme/')).toBeNull();
});

it('selectedCompany follows the address bar', () => {
  vi.stubGlobal('window', { location: { pathname: '/e/acme/entrar' } });
  expect(selectedCompany()).toBe('acme');
  expect(companyPath('/chave')).toBe('/e/acme/chave');
  vi.stubGlobal('window', { location: { pathname: '/entrar' } });
  expect(selectedCompany()).toBeNull();
  expect(companyPath('/chave')).toBe('/chave');
});

it('builds the base path from a validated slug', () => {
  expect(companyBasepath('acme')).toBe('/e/acme');
  expect(() => companyBasepath('../wrong')).toThrow();
});

it('includes the validated company in the Gov.br navigation', () => {
  expect(govbrLoginUrl('acme')).toBe('/oauth2/authorization/govbr?company=acme');
  expect(() => govbrLoginUrl('bad&company=another')).toThrow();
});
