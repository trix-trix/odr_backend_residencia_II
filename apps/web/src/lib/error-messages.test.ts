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

  it('returns the generic text for non-object errors when no fallback is given', () => {
    expect(messageForError(new Error('x'))).toBe(DEFAULT_FALLBACK);
    expect(messageForError('texto')).toBe(DEFAULT_FALLBACK);
  });

  it('returns the given fallback when one is passed', () => {
    expect(messageForError('x', 'Meu fallback')).toBe('Meu fallback');
  });

  it('ignores an unknown code and uses the status or fallback', () => {
    expect(messageForError({ code: 'NOPE', status: 429 })).toBe(errorMessages.RATE_LIMIT_EXCEEDED);
    expect(messageForError({ code: 'NOPE' })).toBe(DEFAULT_FALLBACK);
    expect(messageForError({ code: 'NOPE' }, 'Meu fallback')).toBe('Meu fallback');
  });

  it('keeps SERVICE_UNAVAILABLE for a real unavailable service only', () => {
    expect(messageForError({ status: 503, code: 'SERVICE_UNAVAILABLE' }, 'Meu fallback')).toBe(
      errorMessages.SERVICE_UNAVAILABLE,
    );
  });
});

describe('messageForError on a 404', () => {
  const recovery = 'Não foi possível enviar sua reclamação. Os dados continuam nesta tela.';

  it('uses the caller fallback, with or without the resource code', () => {
    expect(messageForError({ status: 404 }, recovery)).toBe(recovery);
    expect(messageForError({ status: 404, code: 'RESOURCE_NOT_FOUND' }, recovery)).toBe(recovery);
  });

  it('says the item is missing and what to do when there is no fallback', () => {
    const message = messageForError({ status: 404 });
    expect(message).toBe(errorMessages.RESOURCE_NOT_FOUND);
    expect(message).toMatch(/não está mais disponível/);
    expect(message).toMatch(/tente novamente/);
    expect(message).not.toBe(DEFAULT_FALLBACK);
  });

  it('does not treat a 404 with another specific code as missing content', () => {
    expect(messageForError({ status: 404, code: 'INVALID_CATEGORY' }, recovery)).toBe(
      errorMessages.INVALID_CATEGORY,
    );
  });

  it('keeps 401 as the expired-session text whatever the fallback', () => {
    expect(messageForError({ status: 401 }, recovery)).toBe(errorMessages.SESSION_EXPIRED);
  });
});
