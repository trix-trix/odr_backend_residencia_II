// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TicketSummary } from '@residencia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ticketStatusLabels } from '@/lib/labels';

import { TicketList } from './ticket-list';

const createdAt = new Date(2026, 9, 5, 14, 30).toISOString();

function makeTicket(overrides: Partial<TicketSummary> = {}): TicketSummary {
  return {
    id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    trackingCode: 'K7QM-4TXP-92HD',
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: 'HIGH',
    problem: 'Cobrança duplicada',
    categoryId: '6b1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    categoryName: 'Cobrança',
    sectorId: null,
    assigneeId: null,
    createdAt,
    updatedAt: createdAt,
    firstResponseDueAt: createdAt,
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
    ...overrides,
  };
}

const first = makeTicket();
const second = makeTicket({
  id: '7c4e9d20-1a2b-4c3d-9e8f-0a1b2c3d4e5f',
  trackingCode: 'M3WJ-8RTC-45AB',
  status: 'CLOSED',
  priority: null,
  problem: 'Produto com defeito',
  categoryName: 'Produto',
});

function renderList(props: Partial<Parameters<typeof TicketList>[0]> = {}) {
  const handlers = { onOpen: vi.fn(), onNew: vi.fn(), onRetry: vi.fn() };
  const view = render(<TicketList tickets={[first, second]} {...handlers} {...props} />);
  return { ...view, ...handlers };
}

afterEach(cleanup);

describe('TicketList', () => {
  it('lists each ticket with its problem, tracking code and status', () => {
    renderList();

    expect(screen.getByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByText('Produto com defeito')).toBeTruthy();
    expect(screen.getByText('Código K7QM-4TXP-92HD')).toBeTruthy();
    expect(screen.getByText(ticketStatusLabels.IN_SERVICE)).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('calls onOpen with the ticket that was clicked', () => {
    const { onOpen } = renderList();

    fireEvent.click(screen.getByRole('button', { name: /Cobrança duplicada/ }));

    expect(onOpen).toHaveBeenCalledWith(first);
  });

  it('shows the registration date in Brazilian format', () => {
    renderList();

    expect(screen.getAllByText('Registrado em 05/10/2026')).toHaveLength(2);
  });

  it('shows the priority badge only for tickets with a priority', () => {
    renderList();

    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
    expect(screen.queryAllByText(/^Prioridade /)).toHaveLength(1);
  });

  it('shows the empty message and calls onNew from its button', () => {
    const { onNew } = renderList({ tickets: [] });

    expect(screen.getByText('Você ainda não registrou nenhuma reclamação.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar uma reclamação' }));

    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('marks the container busy and shows no tickets while loading', () => {
    const { container } = renderList({ loading: true });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });

  it('shows the error in an alert and calls onRetry', () => {
    const { onRetry } = renderList({ error: 'Falhou' });

    expect(screen.getByRole('alert').textContent).toContain('Falhou');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('calls onNew from the new complaint button when there are tickets', () => {
    const { onNew } = renderList();

    fireEvent.click(screen.getByRole('button', { name: '+ Nova reclamação' }));

    expect(onNew).toHaveBeenCalledTimes(1);
  });
});
