import { describe, expect, it } from 'vitest';

import { formatCpfCnpj, formatDate, formatDateTime, formatFileSize } from './format';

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

describe('formatCpfCnpj', () => {
  it('formats 11-digit CPFs and 14-digit CNPJs', () => {
    expect(formatCpfCnpj('12345678909')).toBe('123.456.789-09');
    expect(formatCpfCnpj('11222333000181')).toBe('11.222.333/0001-81');
  });

  it('returns the trimmed string or an em dash for other inputs', () => {
    expect(formatCpfCnpj('12345')).toBe('12345');
    expect(formatCpfCnpj('   ')).toBe('—');
  });
});
