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

    expect(screen.getByText(ticketStatusLabels[status])).toBeTruthy();
  });
});

describe('PriorityBadge', () => {
  it('shows the high priority label', () => {
    render(<PriorityBadge priority="HIGH" />);

    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
  });

  it('shows the low priority label', () => {
    render(<PriorityBadge priority="LOW" />);

    expect(screen.getByText('Prioridade Baixa')).toBeTruthy();
  });
});
