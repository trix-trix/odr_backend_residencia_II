import { describe, expect, it } from 'vitest';

import { formatCountdown } from '@/lib/format';

describe('formatCountdown', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();

  it('counts whole days left and says when the deadline passed', () => {
    expect(formatCountdown(at(-1), now)).toBe('venceu');
    expect(formatCountdown(at(5), now)).toBe('vence hoje');
    expect(formatCountdown(at(30), now)).toBe('vence amanhã');
    expect(formatCountdown(at(24 * 3 + 2), now)).toBe('vence em 3 dias');
  });
});
