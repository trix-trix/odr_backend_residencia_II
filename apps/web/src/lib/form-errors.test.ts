import { describe, expect, it } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { toFormFailure } from './form-errors';

const FALLBACK = 'Não foi possível salvar. Tente de novo.';

describe('toFormFailure', () => {
  it('uses the catalog message and keeps the server field errors', () => {
    const error = new ApiRequestError(
      422,
      { message: 'm', fieldErrors: { email: 'x' }, code: 'EMPTY_REPORT' },
      'm',
    );
    expect(toFormFailure(error, FALLBACK)).toEqual({
      message: 'Descreva o que aconteceu para continuar.',
      fieldErrors: { email: 'x' },
    });
  });

  it('falls back to the status message when the API sent no code', () => {
    const error = new ApiRequestError(429, null, 'Request failed with status 429');
    expect(toFormFailure(error, FALLBACK).message).toContain('muitas solicitações');
  });

  it('handles an error that is not an API error', () => {
    expect(toFormFailure(new Error('rede'), FALLBACK)).toEqual({
      message: FALLBACK,
      fieldErrors: {},
    });
  });
});
