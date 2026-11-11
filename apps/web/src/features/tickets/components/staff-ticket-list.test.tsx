// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { TicketSummary } from '@residencia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ticketStatusLabels } from '@/lib/labels';

import { StaffTicketList } from './staff-ticket-list';

const updatedAt = new Date(2026, 9, 5, 14, 30).toISOString();
const EMPTY_MESSAGE = 'Você não tem atendimentos.';

function makeTicket(overrides: Partial<TicketSummary> = {}): TicketSummary {
  return {
    id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    trackingCode: 'K7QM-4TXP-92HD',
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: 'HIGH',
    problem: 'Cobrança duplicada',
    categoryId: '6b1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
    categoryName: 'Cobrança indevida',
    sectorId: null,
    assigneeId: null,
    createdAt: updatedAt,
    updatedAt,
    ...overrides,
  };
}

const first = makeTicket();
const second = makeTicket({
  id: '7c4e9d20-1a2b-4c3d-9e8f-0a1b2c3d4e5f',
  trackingCode: 'M3WJ-8RTC-45AB',
  type: 'DENUNCIA',
  status: 'CLOSED',
  priority: null,
  problem: 'Produto com defeito',
  categoryName: 'Produto',
  assigneeId: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
});

function renderList(props: Partial<Parameters<typeof StaffTicketList>[0]> = {}) {
  const handlers = { onOpen: vi.fn(), onRetry: vi.fn() };
  const view = render(
    <StaffTicketList
      tickets={[first, second]}
      emptyMessage={EMPTY_MESSAGE}
      {...handlers}
      {...props}
    />,
  );
  return { ...view, ...handlers };
}

afterEach(cleanup);

describe('StaffTicketList', () => {
  it('shows the problem, badges, type, code, category and last update of each ticket', () => {
    renderList();

    expect(screen.getByText('Cobrança duplicada')).toBeTruthy();
    expect(screen.getByText(ticketStatusLabels.IN_SERVICE)).toBeTruthy();
    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
    expect(screen.getByText('Reclamação')).toBeTruthy();
    expect(screen.getByText('Denúncia')).toBeTruthy();
    expect(screen.getByText('Código K7QM-4TXP-92HD')).toBeTruthy();
    expect(screen.getByText('Cobrança indevida')).toBeTruthy();
    expect(screen.getAllByText('Atualizado em 05/10/2026 14:30')).toHaveLength(2);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('says a ticket has no one assigned when assigneeId is null', () => {
    renderList({ tickets: [first] });

    expect(screen.getByText('Sem responsável')).toBeTruthy();
  });

  it('does not say "Sem responsável" for a ticket that has an assignee', () => {
    renderList({ tickets: [second] });

    expect(screen.queryByText('Sem responsável')).toBeNull();
  });

  it('shows the empty message without a new complaint button', () => {
    renderList({ tickets: [] });

    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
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

  it('calls onOpen with the ticket that was clicked', () => {
    const { onOpen } = renderList();

    fireEvent.click(screen.getByRole('button', { name: /Produto com defeito/ }));

    expect(onOpen).toHaveBeenCalledWith(second);
  });
});
