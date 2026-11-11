import { ErrorCode } from '@residencia/contracts';
import { describe, expect, it } from 'vitest';

import { errorMessages, messageForError } from '@/lib/error-messages';

const DEFAULT_FALLBACK = 'Algo deu errado. Tente novamente.';

describe('errorMessages', () => {
  it('has a non-empty Portuguese text for every ErrorCode', () => {
    for (const code of ErrorCode.options) {
      expect(errorMessages[code].trim(), code).not.toBe('');
    }
  });
});

describe('messageForError', () => {
  it('uses the text of a known code', () => {
    expect(messageForError({ code: 'EMPTY_REPORT' })).toBe(errorMessages.EMPTY_REPORT);
  });

  it('falls back to the status text when there is no code', () => {
    expect(messageForError({ status: 429 })).toBe(errorMessages.RATE_LIMIT_EXCEEDED);
  });

  it('maps an unlisted 5xx status to the internal error text', () => {
    expect(messageForError({ status: 502 })).toBe(errorMessages.INTERNAL_ERROR);
  });

  it('appends the support code to internal errors', () => {
    expect(messageForError({ status: 500, correlationId: 'abc' })).toMatch(/abc\.$/);
  });

  it('returns the default fallback for non-object errors', () => {
    expect(messageForError(new Error('x'))).toBe(DEFAULT_FALLBACK);
    expect(messageForError('texto')).toBe(DEFAULT_FALLBACK);
  });

  it('returns the given fallback when one is passed', () => {
    expect(messageForError('x', 'Meu fallback')).toBe('Meu fallback');
  });

  it('ignores an unknown code and uses the status or fallback', () => {
    expect(messageForError({ code: 'NOPE', status: 429 })).toBe(errorMessages.RATE_LIMIT_EXCEEDED);
    expect(messageForError({ code: 'NOPE' })).toBe(DEFAULT_FALLBACK);
  });
});
