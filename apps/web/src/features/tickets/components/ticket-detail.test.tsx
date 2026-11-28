// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { TicketResponse } from '@residencia/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { TicketDetail } from './ticket-detail';

afterEach(cleanup);

const ASSIGNEE_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';

function buildTicket(overrides: Partial<TicketResponse> = {}): TicketResponse {
  return {
    id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
    trackingCode: 'K7QM-4TXP-92HD',
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: 'HIGH',
    problem: 'Cobrança duplicada',
    categoryId: '5b1c7d33-8e2f-4a10-9c93-4f7a2e0d9b32',
    categoryName: 'Cobrança indevida',
    sectorId: '6c2d8e44-9f3a-4b21-8d04-5a8b3f1e0c43',
    sectorName: 'Financeiro',
    assigneeId: ASSIGNEE_ID,
    assignee: { kind: 'EMPLOYEE', id: ASSIGNEE_ID, name: 'Carla Dias' },
    createdAt: new Date(2026, 9, 5, 14, 30).toISOString(),
    updatedAt: new Date(2026, 9, 6, 9, 15).toISOString(),
    firstResponseDueAt: new Date(2026, 9, 15, 14, 30).toISOString(),
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
    details: 'Cobraram duas vezes',
    incidentDate: '2026-09-12',
    involved: 'Equipe de cobrança',
    proposedSolution: 'Estorno',
    resolutionPath: null,
    resolution: null,
    resolvedAt: null,
    closedAt: null,
    ...overrides,
  };
}

// The value sits in the <dd> next to its <dt>, so look values up by label.
function field(label: string): string | null | undefined {
  return screen.getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
}

describe('TicketDetail', () => {
  it('shows the problem as the heading and the main fields', () => {
    render(<TicketDetail ticket={buildTicket()} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Cobrança duplicada' })).toBeTruthy();
    expect(field('Código de acompanhamento')).toBe('K7QM-4TXP-92HD');
    expect(field('Tipo')).toBe('Reclamação');
    expect(field('Categoria')).toBe('Cobrança indevida');
    expect(field('Setor')).toBe('Financeiro');
    expect(field('Atendente')).toBe('Carla Dias');
    expect(field('Detalhes')).toBe('Cobraram duas vezes');
    expect(field('Data do ocorrido')).toBe('12/09/2026');
  });

  it('shows the status and the priority badges', () => {
    render(<TicketDetail ticket={buildTicket()} />);

    expect(screen.getByText('Em atendimento')).toBeTruthy();
    expect(screen.getByText('Prioridade Alta')).toBeTruthy();
  });

  it('shows the subject and operational details in staff view', () => {
    render(<TicketDetail ticket={buildTicket()} staffView />);

    expect(screen.getByRole('heading', { level: 2, name: 'Cobrança duplicada' })).toBeTruthy();
    expect(field('Descrição')).toBe('Cobraram duas vezes');
    expect(field('Categoria')).toBe('Cobrança indevida');
    expect(screen.queryByText('Código de acompanhamento', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Em atendimento')).toBeNull();
  });

  it('shows the default text when there is no sector or assignee', () => {
    render(<TicketDetail ticket={buildTicket({ sectorName: null, assignee: null })} />);

    expect(field('Setor')).toBe('Ainda não encaminhado');
    expect(field('Atendente')).toBe('Ainda não atribuído');
  });

  it('omits the optional fields that are missing', () => {
    render(<TicketDetail ticket={buildTicket({ details: null, resolution: null })} />);

    expect(screen.queryByText('Detalhes', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('Resultado', { selector: 'dt' })).toBeNull();
  });

  it('shows the resolution fields of a resolved chamado', () => {
    render(
      <TicketDetail
        ticket={buildTicket({
          status: 'RESOLVED',
          resolutionPath: 'MEDIATION',
          resolution: 'Acordo firmado',
          resolvedAt: new Date(2026, 9, 20, 16, 0).toISOString(),
        })}
      />,
    );

    expect(screen.getByText('Mediação')).toBeTruthy();
    expect(screen.getByText('Acordo firmado')).toBeTruthy();
    expect(screen.getByText('Resolvido em', { selector: 'dt' })).toBeTruthy();
  });

  it('shows the problem as literal text, not HTML', () => {
    const { container } = render(<TicketDetail ticket={buildTicket({ problem: '<b>x</b>' })} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('<b>x</b>');
    expect(container.querySelector('b')).toBeNull();
  });
});
