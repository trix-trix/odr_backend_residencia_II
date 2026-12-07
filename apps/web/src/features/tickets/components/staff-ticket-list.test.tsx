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
    firstResponseDueAt: updatedAt,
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
  it('keeps the complete sector name in a wrappable table cell', () => {
    const sectorName = 'Atendimento especializado e acompanhamento de serviços'.replaceAll(' ', '');
    renderList({
      tickets: [makeTicket({ sectorId: 'sector-id' })],
      sectorNames: new Map([['sector-id', sectorName]]),
    });

    const cell = screen.getByRole('cell', { name: new RegExp(sectorName) });
    expect(cell.classList.contains('wrap-anywhere')).toBe(true);
    expect(cell.textContent).toContain(sectorName);
  });

  it('shows API fields in labeled table columns with visual status and priority badges', () => {
    renderList();

    expect(screen.getByRole('table')).toBeTruthy();
    for (const heading of [
      'Protocolo',
      'Tipo',
      'Assunto',
      'Categoria',
      'Prioridade',
      'Situação',
      'Atribuição',
      'Atualizado',
      'Ação',
    ]) {
      expect(screen.getByRole('columnheader', { name: heading })).toBeTruthy();
    }
    expect(screen.getByText('Cobrança duplicada')).toBeTruthy();
    const status = screen.getByText(ticketStatusLabels.IN_SERVICE);
    expect(status).toBeTruthy();
    expect(status.getAttribute('data-tone')).toBe('active');
    expect(status.className).toContain('var(--status-active-bg)');
    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
    expect(screen.getByText('Reclamação')).toBeTruthy();
    expect(screen.getByText('Denúncia')).toBeTruthy();
    expect(screen.getByText('K7QM-4TXP-92HD')).toBeTruthy();
    expect(screen.getByText('Cobrança indevida')).toBeTruthy();
    expect(screen.getAllByText('05/10/2026 14:30')).toHaveLength(2);
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('Responsável definido')).toBeTruthy();
    expect(screen.getByText('Prioridade Alta').closest('td')?.className).toContain('min-w-36');
    expect(status.closest('td')?.className).toContain('min-w-40');
  });

  it('allows horizontal scrolling through the table on narrow screens', () => {
    renderList();

    const scrollRegion = screen.getByRole('region', { name: 'Tabela de atendimentos' });
    expect(scrollRegion.querySelector('[data-slot="table-container"]')?.className).toContain(
      'overflow-x-auto',
    );
    expect(scrollRegion.getAttribute('tabindex')).toBe('0');
    expect(scrollRegion.querySelector('table')).not.toBeNull();
    expect(screen.getByText(/Deslize a tabela horizontalmente/)).toBeTruthy();
  });

  it('keeps the details action fixed on the right with opaque backgrounds', () => {
    renderList();

    const header = screen.getByRole('columnheader', { name: 'Ação' });
    const action = screen.getByRole('button', { name: 'Ver atendimento: Cobrança duplicada' });
    const cell = action.closest('td');

    expect(header.className).toContain('staff-table-action');
    expect(header.className).toContain('min-w-32');
    expect(cell?.className).toContain('staff-table-action');
    expect(cell?.className).toContain('min-w-32');
    expect(action.textContent).toContain('Detalhes');
  });

  it('says a ticket has no one assigned when assigneeId is null', () => {
    renderList({ tickets: [first] });

    expect(screen.getByText('Sem responsável')).toBeTruthy();
  });

  it('does not say "Sem responsável" for a ticket that has an assignee', () => {
    renderList({ tickets: [second] });

    expect(screen.queryByText('Sem responsável')).toBeNull();
    expect(screen.getByText('Responsável definido')).toBeTruthy();
  });

  it('shows the empty message without a new complaint button', () => {
    renderList({ tickets: [] });

    expect(screen.getByText(EMPTY_MESSAGE)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('marks the container busy and shows no tickets while loading', () => {
    const { container } = renderList({ loading: true });

    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryAllByRole('row')).toHaveLength(0);
  });

  it('shows the error in an alert and calls onRetry', () => {
    const { onRetry } = renderList({ error: 'Falhou' });

    expect(screen.getByRole('alert').textContent).toContain('Falhou');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('calls onOpen with the ticket that was clicked', () => {
    const { onOpen } = renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Ver atendimento: Produto com defeito' }));

    expect(onOpen).toHaveBeenCalledWith(second);
  });
});
