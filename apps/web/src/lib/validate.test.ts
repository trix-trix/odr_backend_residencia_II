import { LoginRequest, RegisterRequest } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import { validate } from './validate';

describe('validate', () => {
  it('returns the parsed data when the values are valid', () => {
    const result = validate(LoginRequest, { email: ' ana@exemplo.com ', password: 'x' });
    expect(result.errors).toBeNull();
    expect(result.data).toEqual({ email: 'ana@exemplo.com', password: 'x' });
  });

  it('reports a malformed e-mail in Portuguese', () => {
    const result = validate(LoginRequest, { email: 'sem-arroba', password: 'x' });
    expect(result.errors).toEqual({ email: 'Informe um e-mail válido.' });
  });

  it('asks to fill a required field that is empty or missing', () => {
    const empty = validate(LoginRequest, { email: 'ana@exemplo.com', password: '' });
    expect(empty.errors).toEqual({ password: 'Preencha este campo.' });
    const missing = validate(LoginRequest, { email: 'ana@exemplo.com' });
    expect(missing.errors).toEqual({ password: 'Preencha este campo.' });
  });

  it('states the minimum length of a short password', () => {
    const result = validate(RegisterRequest, {
      name: 'Ana',
      email: 'ana@exemplo.com',
      password: 'curta',
    });
    expect(result.errors).toEqual({ password: 'Use pelo menos 12 caracteres.' });
  });

  it('keeps only the first problem of each field', () => {
    const result = validate(RegisterRequest, { name: '', email: '', password: '' });
    expect(Object.keys(result.errors ?? {}).sort()).toEqual(['email', 'name', 'password']);
  });
});
