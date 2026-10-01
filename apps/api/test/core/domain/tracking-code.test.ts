import { describe, expect, it } from 'vitest';

import { TrackingCode } from '../../../src/core/domain/tracking-code';

/** The código de acompanhamento is transcribed by hand, so its shape matters as much as its randomness. */
describe('TrackingCode', () => {
  it('is grouped so a person can read it back over the phone', () => {
    expect(TrackingCode.generate()).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  });

  it('excludes the characters that are mistranscribed for each other', () => {
    // I/1, L/1, O/0 and U/V are the pairs a handwritten code loses.
    for (let attempt = 0; attempt < 500; attempt++) {
      expect(TrackingCode.generate()).not.toMatch(/[ILOU01\s]/);
    }
  });

  it('does not repeat across a reasonable number of tickets', () => {
    const codes = new Set<string>();
    for (let attempt = 0; attempt < 2_000; attempt++) {
      codes.add(TrackingCode.generate());
    }
    // Not a uniqueness guarantee: the unique constraint on ticket.tracking_code is.
    expect(codes.size).toBe(2_000);
  });

  it('accepts only its own shape', () => {
    expect(TrackingCode.isWellFormed(TrackingCode.generate())).toBe(true);

    for (const presented of [
      null,
      '',
      'ABCD-EFGH',
      'ABCD-EFGH-JKMN-PQRS',
      'ABC-EFGH-JKMN',
      'abcd-efgh-jkmn',
      // Contains excluded characters, so it cannot be one this minted.
      'ABCI-EFGH-JKMN',
      'ABC0-EFGH-JKMN',
    ]) {
      expect(TrackingCode.isWellFormed(presented)).toBe(false);
    }
  });
});
