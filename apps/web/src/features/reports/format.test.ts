import { describe, expect, it, vi } from 'vitest';

import {
  dateInputToRange,
  formatDuration,
  formatPercent,
  formatSatisfactionResponses,
  formatSatisfactionScore,
} from './format';

describe('formatDuration', () => {
  it('returns an em dash for null, negative, or non-finite values', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(-10)).toBe('—');
    expect(formatDuration(Number.NaN)).toBe('—');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('formats durations under a minute in seconds', () => {
    expect(formatDuration(0)).toBe('0 s');
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(42.4)).toBe('42 s');
  });

  it('formats durations under an hour in minutes', () => {
    expect(formatDuration(59.6)).toBe('1 min');
    expect(formatDuration(60)).toBe('1 min');
    expect(formatDuration(90)).toBe('2 min');
    expect(formatDuration(1800)).toBe('30 min');
  });

  it('formats durations under a day in hours and optional minutes', () => {
    expect(formatDuration(3599)).toBe('1 h');
    expect(formatDuration(7200)).toBe('2 h');
    expect(formatDuration(8100)).toBe('2 h 15 min');
  });

  it('formats durations of a day or more in days and optional hours', () => {
    expect(formatDuration(86399)).toBe('1 d');
    expect(formatDuration(86400)).toBe('1 d');
    expect(formatDuration(259200)).toBe('3 d');
    expect(formatDuration(273600)).toBe('3 d 4 h');
  });
});

describe('formatPercent', () => {
  it('returns an em dash for null or non-finite values', () => {
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(Number.NaN)).toBe('—');
    expect(formatPercent(Number.POSITIVE_INFINITY)).toBe('—');
  });

  it('formats rates as percentages with a Portuguese decimal comma', () => {
    expect(formatPercent(0)).toBe('0,0%');
    expect(formatPercent(0.75)).toBe('75,0%');
    expect(formatPercent(0.6667)).toBe('66,7%');
    expect(formatPercent(1)).toBe('100,0%');
  });
});

describe('formatSatisfactionScore', () => {
  it('returns an em dash for null or non-finite values', () => {
    expect(formatSatisfactionScore(null)).toBe('—');
    expect(formatSatisfactionScore(Number.NaN)).toBe('—');
  });

  it('formats averages on a 5-point scale with a decimal comma', () => {
    expect(formatSatisfactionScore(4.33)).toBe('4,3 / 5');
    expect(formatSatisfactionScore(5)).toBe('5,0 / 5');
    expect(formatSatisfactionScore(1)).toBe('1,0 / 5');
  });
});

describe('formatSatisfactionResponses', () => {
  it('uses Portuguese singular, plural, and empty phrasing', () => {
    expect(formatSatisfactionResponses(0)).toBe('Sem avaliações');
    expect(formatSatisfactionResponses(1)).toBe('1 avaliação');
    expect(formatSatisfactionResponses(12)).toBe('12 avaliações');
  });
});

describe('dateInputToRange', () => {
  it('omits empty bounds', () => {
    expect(dateInputToRange('', '')).toEqual({});
    expect(dateInputToRange('   ', '')).toEqual({});
  });

  it.each([
    ['America/Maceio', '2026-03-08T03:00:00.000Z', '2026-03-09T02:59:59.999Z'],
    ['Asia/Tokyo', '2026-03-07T15:00:00.000Z', '2026-03-08T14:59:59.999Z'],
    ['America/New_York', '2026-03-08T05:00:00.000Z', '2026-03-09T03:59:59.999Z'],
    ['UTC', '2026-03-08T00:00:00.000Z', '2026-03-08T23:59:59.999Z'],
  ])('uses inclusive local day boundaries in %s', (zone, from, to) => {
    vi.stubEnv('TZ', zone);
    try {
      const day = '2026-03-08';
      expect(dateInputToRange(day, '')).toEqual({ from });
      expect(dateInputToRange('', day)).toEqual({ to });
      const range = dateInputToRange(day, day);
      expect(range).toEqual({ from, to });
      const records = [
        new Date(Date.parse(from) - 1).toISOString(),
        from,
        to,
        new Date(Date.parse(to) + 1).toISOString(),
      ];
      expect(records.filter((record) => record >= range.from! && record <= range.to!)).toEqual([
        from,
        to,
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
