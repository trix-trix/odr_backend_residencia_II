import { describe, expect, it } from 'vitest';

import { formatTitle } from './document-title';

describe('formatTitle', () => {
  it('falls back to ODR while the company name is unknown', () => {
    expect(formatTitle('Entrar')).toBe('Entrar · ODR');
  });

  it('uses the company name when it is known', () => {
    expect(formatTitle('Entrar', 'Acme')).toBe('Entrar · Acme');
  });
});
