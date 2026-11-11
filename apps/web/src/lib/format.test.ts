import { describe, expect, it } from 'vitest';

import { formatDate, formatDateTime, formatFileSize } from './format';

// Local time, so the expected strings hold in any timezone.
const iso = new Date(2026, 9, 5, 14, 30).toISOString();

describe('formatDate', () => {
  it('formats an ISO timestamp as dd/MM/yyyy', () => {
    expect(formatDate(iso)).toBe('05/10/2026');
  });

  it('returns an em dash for an invalid date', () => {
    expect(formatDate('lixo')).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('formats an ISO timestamp as dd/MM/yyyy HH:mm', () => {
    expect(formatDateTime(iso)).toBe('05/10/2026 14:30');
  });

  it('returns an em dash for an invalid date', () => {
    expect(formatDateTime('lixo')).toBe('—');
  });
});

describe('formatFileSize', () => {
  it('shows bytes below 1 KB', () => {
    expect(formatFileSize(512)).toBe('512 B');
  });

  it('shows KB with one decimal and a comma', () => {
    expect(formatFileSize(1536)).toBe('1,5 KB');
  });

  it('shows MB with one decimal and a comma', () => {
    expect(formatFileSize(10485760)).toBe('10,0 MB');
  });

  it('returns an em dash for negative or NaN sizes', () => {
    expect(formatFileSize(-1)).toBe('—');
    expect(formatFileSize(Number.NaN)).toBe('—');
  });
});
