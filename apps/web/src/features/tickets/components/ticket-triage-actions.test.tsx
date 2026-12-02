// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccountResponse, Permission, TicketResponse } from '@residencia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listAssignees, listSectors } from '@/features/catalog/api';
import { assignTicket, prioritizeTicket, routeTicket } from '@/features/tickets/api';

import { TicketTriageActions } from './ticket-triage-actions';

vi.mock('@/features/tickets/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/tickets/api')>()),
  prioritizeTicket: vi.fn(),
  assignTicket: vi.fn(),
  routeTicket: vi.fn(),
}));

vi.mock('@/features/catalog/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/catalog/api')>()),
  listSectors: vi.fn(),
  listAssignees: vi.fn(),
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
});

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const ACCOUNT_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const SECTOR_ID = '7c6d2e55-0f4b-4a3c-9eb5-6b9d4c2f1a54';
const DISABLED_SECTOR_ID = '8d7e3f66-1a5c-4b4d-8fc6-7c0e5d3a2b65';

function buildTicket(overrides: Partial<TicketResponse> = {}): TicketResponse {
  return {
    id: TICKET_ID,
    trackingCode: 'K7QM-4TXP-92HD',
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: null,
    problem: 'Cobrança duplicada',
    categoryId: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    categoryName: 'Cobrança indevida',
    sectorId: null,
    assigneeId: null,
    createdAt: new Date(2026, 9, 5, 14, 30).toISOString(),
    updatedAt: new Date(2026, 9, 5, 14, 30).toISOString(),
    firstResponseDueAt: new Date(2026, 9, 15, 14, 30).toISOString(),
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
    details: null,
    incidentDate: null,
    involved: null,
    proposedSolution: null,
    resolutionPath: null,
    resolution: null,
    resolvedAt: null,
    closedAt: null,
    sectorName: null,
    assignee: null,
    ...overrides,
  };
}

function buildAccount(permissions: Permission[]): AccountResponse {
  return {
    id: ACCOUNT_ID,
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'SECTOR',
    role: {
      id: '9e8f4a77-2b6d-4c5e-9d07-8e1f6b4c3a76',
      code: null,
      name: 'Atendente',
      scope: 'SECTOR',
      permissions,
    },
    permissions,
  };
}

function renderActions(ticket: TicketResponse, account: AccountResponse) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TicketTriageActions ticket={ticket} account={account} />
    </QueryClientProvider>,
  );
}

describe('TicketTriageActions', () => {
  it('renders nothing when the account has none of the triage permissions', () => {
    const { container } = renderActions(buildTicket(), buildAccount(['TICKET_VIEW_ALL']));

    expect(container.firstChild).toBeNull();
    expect(listSectors).not.toHaveBeenCalled();
  });

  it('prioritises the chamado with the chosen priority', async () => {
    const user = userEvent.setup();
    renderActions(buildTicket(), buildAccount(['TICKET_PRIORITIZE']));

    const button = screen.getByRole('button', { name: 'Definir prioridade' });
    expect(button.hasAttribute('disabled')).toBe(true);

    expect(screen.getAllByText('Prioridade')).toHaveLength(1);
    await user.selectOptions(screen.getByLabelText('Prioridade'), 'HIGH');
    await user.click(button);

    expect(vi.mocked(prioritizeTicket).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { priority: 'HIGH' },
    ]);
    expect((await screen.findByRole('status')).textContent).toBe('Prioridade atualizada.');
  });

  it('lets the staff member take the chamado', async () => {
    const user = userEvent.setup();
    renderActions(buildTicket(), buildAccount(['TICKET_RESPOND']));

    await user.click(screen.getByRole('button', { name: 'Assumir atendimento' }));

    expect(vi.mocked(assignTicket).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { assigneeId: ACCOUNT_ID },
    ]);
    expect((await screen.findByRole('status')).textContent).toBe('Você assumiu o atendimento.');
  });

  it('says so instead of offering to take a chamado already assigned to the account', () => {
    renderActions(
      buildTicket({
        assigneeId: ACCOUNT_ID,
        assignee: { kind: 'EMPLOYEE', id: ACCOUNT_ID, name: 'Marina Lopes' },
      }),
      buildAccount(['TICKET_RESPOND']),
    );

    expect(screen.getByText('Você é o responsável por este caso.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Assumir atendimento' })).toBeNull();
  });

  it('routes the chamado to an enabled sector only', async () => {
    vi.mocked(listSectors).mockResolvedValue([
      {
        id: SECTOR_ID,
        name: 'Atendimento ao cliente',
        description: null,
        enabled: true,
        version: 0,
      },
      {
        id: DISABLED_SECTOR_ID,
        name: 'Jurídico antigo',
        description: null,
        enabled: false,
        version: 0,
      },
    ]);
    const user = userEvent.setup();
    renderActions(buildTicket(), buildAccount(['TICKET_ASSIGN']));

    const select = await screen.findByLabelText('Setor');
    expect(screen.queryByRole('option', { name: 'Jurídico antigo' })).toBeNull();

    await user.selectOptions(select, SECTOR_ID);
    await user.click(screen.getByRole('button', { name: 'Encaminhar ao setor' }));

    expect(vi.mocked(routeTicket).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { sectorId: SECTOR_ID },
    ]);
    expect((await screen.findByRole('status')).textContent).toBe('Caso encaminhado ao setor.');
  });

  it('assigns the chamado to another mediator from the picker', async () => {
    const OTHER_EMPLOYEE_ID = '99999999-9999-9999-9999-999999999999';
    vi.mocked(listAssignees).mockResolvedValue([
      {
        id: OTHER_EMPLOYEE_ID,
        name: 'Carlos Mediador',
        sectorId: SECTOR_ID,
        sectorName: 'Setor A',
      },
    ]);
    const user = userEvent.setup();
    renderActions(buildTicket(), buildAccount(['TICKET_ASSIGN']));

    const select = await screen.findByLabelText('Mediador / Atendente');
    const assignButton = screen.getByRole('button', { name: 'Atribuir' });
    expect(assignButton.classList.contains('bg-primary')).toBe(true);
    expect(assignButton.hasAttribute('disabled')).toBe(true);
    await user.selectOptions(select, OTHER_EMPLOYEE_ID);
    expect(assignButton.hasAttribute('disabled')).toBe(false);
    await user.click(assignButton);

    expect(vi.mocked(assignTicket).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { assigneeId: OTHER_EMPLOYEE_ID },
    ]);
  });

  it('does not load sectors without the assign permission', () => {
    renderActions(buildTicket(), buildAccount(['TICKET_PRIORITIZE']));

    expect(listSectors).not.toHaveBeenCalled();
  });

  it('offers no triage once the chamado is closed', () => {
    const { container } = renderActions(
      buildTicket({ status: 'CLOSED' }),
      buildAccount(['TICKET_PRIORITIZE', 'TICKET_RESPOND', 'TICKET_ASSIGN']),
    );
    expect(container.innerHTML).toBe('');
  });

  it('keeps only the priority once the chamado is resolved', () => {
    renderActions(
      buildTicket({ status: 'RESOLVED' }),
      buildAccount(['TICKET_PRIORITIZE', 'TICKET_RESPOND']),
    );
    expect(screen.getByRole('button', { name: 'Definir prioridade' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Assumir atendimento' })).toBeNull();
  });

  it('shows the API error in an alert', async () => {
    vi.mocked(prioritizeTicket).mockRejectedValue(new Error('x'));
    const user = userEvent.setup();
    renderActions(buildTicket(), buildAccount(['TICKET_PRIORITIZE']));

    await user.selectOptions(screen.getByLabelText('Prioridade'), 'LOW');
    await user.click(screen.getByRole('button', { name: 'Definir prioridade' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Não foi possível alterar a prioridade. Tente de novo.');
  });
});
