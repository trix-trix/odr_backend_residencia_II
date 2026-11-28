// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccountResponse, SlaStatus, TicketResponse } from '@residencia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as ticketsApi from '@/features/tickets/api';

import { ReopenTicketPanel } from './reopen-ticket-panel';
import { SlaBadge } from './sla-badge';

afterEach(cleanup);

const BASE_TICKET: TicketResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  trackingCode: 'K7QM-4TXP-92HD',
  type: 'RECLAMACAO',
  status: 'RESOLVED',
  priority: 'MEDIUM',
  problem: 'Cobrança duplicada',
  categoryId: '22222222-2222-4222-8222-222222222222',
  categoryName: 'Cobrança',
  sectorId: null,
  sectorName: null,
  assigneeId: null,
  assignee: null,
  details: null,
  incidentDate: null,
  involved: null,
  proposedSolution: null,
  resolutionPath: 'NEGOTIATION',
  resolution: 'Estorno realizado',
  createdAt: '2026-06-01T12:00:00.000Z',
  updatedAt: '2026-06-02T12:00:00.000Z',
  resolvedAt: '2026-06-02T12:00:00.000Z',
  closedAt: null,
  firstResponseDueAt: '2026-06-11T12:00:00.000Z',
  firstRespondedAt: '2026-06-02T12:00:00.000Z',
  consumerReplyDueAt: '2026-06-12T12:00:00.000Z',
  slaStatus: 'MET',
};

const CONSUMER_ACCOUNT: AccountResponse = {
  id: '33333333-3333-4333-8333-333333333333',
  kind: 'CONSUMER',
  name: 'Maria',
  email: 'maria@example.com',
  anonymous: false,
  sectorId: null,
  role: null,
  scope: 'SELF',
  permissions: ['TICKET_SUBMIT', 'TICKET_VIEW_OWN', 'TICKET_REPLY', 'SURVEY_RESPOND'],
};

const SUPERVISOR_ACCOUNT: AccountResponse = {
  id: '44444444-4444-4444-8444-444444444444',
  kind: 'EMPLOYEE',
  name: 'Gerente',
  email: null,
  anonymous: false,
  sectorId: null,
  role: {
    id: '66666666-6666-4666-8666-666666666666',
    code: 'MANAGER',
    name: 'Gerente',
    scope: 'SECTOR',
    permissions: ['TICKET_VIEW_ALL', 'TICKET_ASSIGN', 'TICKET_RESPOND'],
  },
  scope: 'SECTOR',
  permissions: ['TICKET_VIEW_ALL', 'TICKET_ASSIGN', 'TICKET_RESPOND'],
};

const MEDIATOR_ACCOUNT: AccountResponse = {
  ...SUPERVISOR_ACCOUNT,
  id: '55555555-5555-4555-8555-555555555555',
  role: {
    id: '77777777-7777-4777-8777-777777777777',
    code: 'MEDIATOR',
    name: 'Mediador',
    scope: 'SELF',
    permissions: ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND'],
  },
  scope: 'SELF',
  permissions: ['TICKET_VIEW_ASSIGNED', 'TICKET_RESPOND'],
};

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('SlaBadge', () => {
  it.each<[SlaStatus, string]>([
    ['ON_TRACK', 'Dentro do prazo'],
    ['DUE_TODAY', 'Vence hoje'],
    ['OVERDUE', 'Atrasado'],
    ['MET', 'Respondido'],
  ])('renders accessible text label for %s', (status, label) => {
    render(<SlaBadge status={status} />);
    expect(screen.getByText(label)).toBeTruthy();
  });

  it('uses destructive styling for OVERDUE', () => {
    render(<SlaBadge status="OVERDUE" />);
    const badge = screen.getByText('Atrasado');
    expect(badge.getAttribute('data-variant')).toBe('destructive');
  });
});

describe('ReopenTicketPanel', () => {
  it('allows consumer to reopen a RESOLVED ticket with a reason', async () => {
    const user = userEvent.setup();
    const reopenSpy = vi.spyOn(ticketsApi, 'reopenTicket').mockResolvedValue({
      ...BASE_TICKET,
      status: 'IN_SERVICE',
      resolvedAt: null,
      consumerReplyDueAt: null,
    });

    renderWithQuery(<ReopenTicketPanel ticket={BASE_TICKET} account={CONSUMER_ACCOUNT} />);
    await user.click(screen.getByRole('button', { name: /Reabrir chamado/i }));
    await user.type(screen.getByLabelText(/Motivo da reabertura/i), 'O estorno não foi efetuado');
    await user.click(screen.getByRole('button', { name: /Confirmar reabertura/i }));

    await waitFor(() => {
      expect(reopenSpy).toHaveBeenCalledWith(BASE_TICKET.id, {
        reason: 'O estorno não foi efetuado',
      });
    });
    reopenSpy.mockRestore();
  });

  it('renders for supervisors with TICKET_ASSIGN but hides for mediators without it', () => {
    const { rerender } = renderWithQuery(
      <ReopenTicketPanel ticket={BASE_TICKET} account={SUPERVISOR_ACCOUNT} />,
    );
    expect(screen.getByRole('button', { name: /Reabrir chamado/i })).toBeTruthy();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ReopenTicketPanel ticket={BASE_TICKET} account={MEDIATOR_ACCOUNT} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole('button', { name: /Reabrir chamado/i })).toBeNull();
  });

  it('does not render for non-RESOLVED tickets', () => {
    renderWithQuery(
      <ReopenTicketPanel
        ticket={{ ...BASE_TICKET, status: 'CLOSED', closedAt: '2026-06-03T12:00:00.000Z' }}
        account={CONSUMER_ACCOUNT}
      />,
    );
    expect(screen.queryByRole('button', { name: /Reabrir chamado/i })).toBeNull();
  });
});
