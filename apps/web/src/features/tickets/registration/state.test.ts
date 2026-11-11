import { describe, expect, it } from 'vitest';

import {
  checkAttachment,
  emptyRegistration,
  toCreateRequest,
  validateAll,
  validateStep,
  type RegistrationValues,
} from './state';

const valid: RegistrationValues = {
  ...emptyRegistration,
  categoryId: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  problem: 'Fui cobrado duas vezes pela mesma compra.',
};

describe('validateStep', () => {
  it('asks for a problem on the first step', () => {
    expect(validateStep('problem', emptyRegistration)).toEqual({
      problem: 'Preencha este campo.',
    });
  });

  it('accepts a described problem', () => {
    expect(validateStep('problem', valid)).toEqual({});
  });

  it('asks for a category on the second step', () => {
    expect(validateStep('category', emptyRegistration)).toEqual({
      categoryId: 'Escolha uma categoria.',
    });
    expect(validateStep('category', valid)).toEqual({});
  });

  it('lets every detail stay empty', () => {
    expect(validateStep('details', valid)).toEqual({});
  });

  it('refuses an incident date in the future', () => {
    const now = new Date(2026, 9, 5, 12, 0);
    expect(validateStep('details', { ...valid, incidentDate: '2026-10-06' }, now)).toEqual({
      incidentDate: 'A data do ocorrido não pode estar no futuro.',
    });
    expect(validateStep('details', { ...valid, incidentDate: '2026-10-05' }, now)).toEqual({});
  });

  it('never blocks the media and review steps', () => {
    expect(validateStep('media', emptyRegistration)).toEqual({});
    expect(validateStep('review', emptyRegistration)).toEqual({});
  });
});

describe('validateAll', () => {
  it('reports the first step with a problem', () => {
    const result = validateAll(emptyRegistration);
    expect(result.firstInvalidStep).toBe('problem');
    expect(Object.keys(result.errors).sort()).toEqual(['categoryId', 'problem']);
  });

  it('is clean for a complete form', () => {
    expect(validateAll(valid)).toEqual({ errors: {}, firstInvalidStep: null });
  });
});

describe('toCreateRequest', () => {
  it('trims text and leaves empty fields out', () => {
    const request = toCreateRequest({
      ...valid,
      problem: '  Cobrança duplicada  ',
      details: '   ',
    });
    expect(request).toEqual({
      type: 'RECLAMACAO',
      categoryId: valid.categoryId,
      problem: 'Cobrança duplicada',
    });
  });

  it('refuses a form without a category instead of letting a schema error out', () => {
    expect(() => toCreateRequest({ ...valid, categoryId: '' })).toThrow(
      'Escolha uma categoria antes de enviar.',
    );
  });

  it('keeps the optional fields that were filled in', () => {
    const request = toCreateRequest({
      ...valid,
      details: 'Duas vezes',
      incidentDate: '2026-09-12',
    });
    expect(request.details).toBe('Duas vezes');
    expect(request.incidentDate).toBe('2026-09-12');
  });
});

describe('checkAttachment', () => {
  it('accepts an image within the limits', () => {
    expect(checkAttachment({ type: 'image/png', size: 1000 }, 0)).toBeNull();
  });

  it('refuses a type the API does not take', () => {
    expect(checkAttachment({ type: 'video/mp4', size: 1000 }, 0)).toContain(
      'JPEG, PNG, WebP e PDF',
    );
  });

  it('refuses a file over 10 MB', () => {
    const size = 10 * 1024 * 1024 + 1;
    expect(checkAttachment({ type: 'application/pdf', size }, 0)).toContain('10 MB');
  });

  it('refuses a twenty-first file', () => {
    expect(checkAttachment({ type: 'image/png', size: 1 }, 20)).toContain('20 arquivos');
  });
});
