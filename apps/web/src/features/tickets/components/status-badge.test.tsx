// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { TicketStatus } from '@residencia/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { ticketStatusLabels } from '@/lib/labels';

import { PriorityBadge, StatusBadge } from './status-badge';

afterEach(cleanup);

describe('StatusBadge', () => {
  it.each(TicketStatus.options)('shows the label of %s', (status) => {
    render(<StatusBadge status={status} />);

    const badge = screen.getByText(ticketStatusLabels[status]);
    expect(badge).toBeTruthy();
    expect(badge.className).toContain('whitespace-nowrap');
    expect(badge.className).toContain('min-w-max');
  });
});

describe('PriorityBadge', () => {
  it('shows the high priority label', () => {
    render(<PriorityBadge priority="HIGH" />);

    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
  });

  it('shows the low priority label', () => {
    render(<PriorityBadge priority="LOW" />);

    const badge = screen.getByText('Prioridade Baixa');
    expect(badge).toBeTruthy();
    expect(badge.className).toContain('whitespace-nowrap');
    expect(badge.className).toContain('min-w-max');
  });
});
