// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccountResponse, Permission, TicketResponse } from '@residencia/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { chooseResolutionPath, closeTicket, resolveTicket } from '@/features/tickets/api';

import { ResolutionSteps } from './ticket-resolution-actions';

vi.mock('@/features/tickets/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/tickets/api')>()),
  chooseResolutionPath: vi.fn(),
  resolveTicket: vi.fn(),
  closeTicket: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';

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

function buildAccount(...permissions: Permission[]): AccountResponse {
  return {
    id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'SECTOR',
    role: {
      id: '7d1e2f30-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
      code: null,
      name: 'Suporte N1',
      scope: 'SECTOR',
      permissions,
    },
    permissions,
  };
}

function renderActions(
  account: AccountResponse,
  ticket: TicketResponse = buildTicket(),
  ...rest: [openMediation?: boolean]
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ResolutionSteps
        ticket={ticket}
        account={account}
        openMediation={rest.length > 0 ? rest[0] : false}
      />
    </QueryClientProvider>,
  );
}

/** The bloco titled `title`, so assertions stay inside one action's controls. */
function block(title: string) {
  return within(screen.getByRole('region', { name: title }));
}

beforeEach(() => {
  vi.mocked(chooseResolutionPath).mockReset();
  vi.mocked(resolveTicket).mockReset();
  vi.mocked(closeTicket).mockReset();
});

afterEach(cleanup);

describe('ResolutionSteps', () => {
  it('registers a resolution path, leaving out an empty note', async () => {
    const user = userEvent.setup();
    vi.mocked(chooseResolutionPath).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_RESPOND'));

    const path = block('Caminho de resolução');
    await user.selectOptions(path.getByLabelText('Como será resolvido?'), 'NEGOTIATION');
    await user.click(path.getByRole('button', { name: 'Registrar caminho' }));

    await waitFor(() => expect(chooseResolutionPath).toHaveBeenCalledTimes(1));
    expect(vi.mocked(chooseResolutionPath).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { path: 'NEGOTIATION' },
    ]);
  });

  it('sends the trimmed note with the resolution path', async () => {
    const user = userEvent.setup();
    vi.mocked(chooseResolutionPath).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_RESPOND'));

    const path = block('Caminho de resolução');
    await user.selectOptions(path.getByLabelText('Como será resolvido?'), 'NEGOTIATION');
    await user.type(path.getByLabelText('Observação (opcional)'), '  Cliente aceitou  ');
    await user.click(path.getByRole('button', { name: 'Registrar caminho' }));

    await waitFor(() => expect(chooseResolutionPath).toHaveBeenCalledTimes(1));
    expect(vi.mocked(chooseResolutionPath).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { path: 'NEGOTIATION', note: 'Cliente aceitou', notePublic: false },
    ]);
  });

  it('marks the note public only when the box is ticked', async () => {
    const user = userEvent.setup();
    vi.mocked(chooseResolutionPath).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_RESPOND'));

    const path = block('Caminho de resolução');
    await user.selectOptions(path.getByLabelText('Como será resolvido?'), 'NEGOTIATION');
    await user.type(path.getByLabelText('Observação (opcional)'), 'Vamos negociar o valor');
    await user.click(path.getByRole('checkbox', { name: 'Mostrar esta observação ao consumidor' }));
    await user.click(path.getByRole('button', { name: 'Registrar caminho' }));

    await waitFor(() => expect(chooseResolutionPath).toHaveBeenCalledTimes(1));
    expect(vi.mocked(chooseResolutionPath).mock.calls[0]?.[1]).toEqual({
      path: 'NEGOTIATION',
      note: 'Vamos negociar o valor',
      notePublic: true,
    });
  });

  it('asks for a resolution path before registering one', async () => {
    const user = userEvent.setup();
    renderActions(buildAccount('TICKET_RESPOND'));

    const path = block('Caminho de resolução');
    await user.click(path.getByRole('button', { name: 'Registrar caminho' }));

    expect(path.getByRole('alert').textContent).toBe('Escolha uma opção válida.');
    expect(chooseResolutionPath).not.toHaveBeenCalled();
  });

  it('does not resolve without a resolution text', async () => {
    const user = userEvent.setup();
    renderActions(buildAccount('TICKET_RESPOND'));

    const resolve = block('Resolver o caso');
    await user.click(resolve.getByRole('button', { name: 'Resolver caso' }));

    expect(resolve.getByText('Preencha este campo.')).toBeTruthy();
    expect(resolveTicket).not.toHaveBeenCalled();
  });

  it('resolves the case with the chosen path and the resolution text', async () => {
    const user = userEvent.setup();
    vi.mocked(resolveTicket).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_RESPOND'));

    const resolve = block('Resolver o caso');
    await user.selectOptions(resolve.getByLabelText('Caminho usado'), 'MEDIATION');
    await user.type(resolve.getByLabelText('Resolução'), 'Acordo firmado em mediação');
    await user.click(resolve.getByRole('button', { name: 'Resolver caso' }));

    await waitFor(() => expect(resolveTicket).toHaveBeenCalledTimes(1));
    expect(vi.mocked(resolveTicket).mock.calls[0]?.slice(0, 2)).toEqual([
      TICKET_ID,
      { resolutionPath: 'MEDIATION', resolution: 'Acordo firmado em mediação' },
    ]);
  });

  it('shows no closing block without the close permission', () => {
    renderActions(buildAccount('TICKET_RESPOND'));

    expect(screen.queryByRole('region', { name: 'Encerrar o caso' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Encerrar caso' })).toBeNull();
  });

  it('asks for confirmation before closing and does nothing on cancel', async () => {
    const user = userEvent.setup();
    renderActions(buildAccount('TICKET_CLOSE'), buildTicket({ status: 'RESOLVED' }));

    const close = block('Encerrar o caso');
    await user.click(close.getByRole('button', { name: 'Encerrar caso' }));
    expect(close.getByText('Confirmar encerramento?')).toBeTruthy();

    await user.click(close.getByRole('button', { name: 'Cancelar' }));

    expect(close.queryByText('Confirmar encerramento?')).toBeNull();
    expect(closeTicket).not.toHaveBeenCalled();
  });

  it('closes the case only after the confirmation', async () => {
    const user = userEvent.setup();
    vi.mocked(closeTicket).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_CLOSE'), buildTicket({ status: 'RESOLVED' }));

    const close = block('Encerrar o caso');
    await user.click(close.getByRole('button', { name: 'Encerrar caso' }));
    await user.click(close.getByRole('button', { name: 'Sim, encerrar' }));

    await waitFor(() => expect(closeTicket).toHaveBeenCalledTimes(1));
    expect(vi.mocked(closeTicket).mock.calls[0]?.slice(0, 2)).toEqual([TICKET_ID, {}]);
  });

  it('says the case is closed and offers no actions once it is closed', () => {
    renderActions(
      buildAccount('TICKET_RESPOND', 'TICKET_CLOSE'),
      buildTicket({ status: 'CLOSED' }),
    );

    expect(screen.getByText('Este caso está encerrado.')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('shows a failure only in the block that failed', async () => {
    const user = userEvent.setup();
    vi.mocked(resolveTicket).mockRejectedValue(new Error('network down'));
    renderActions(buildAccount('TICKET_RESPOND'));

    const resolve = block('Resolver o caso');
    await user.selectOptions(resolve.getByLabelText('Caminho usado'), 'NEGOTIATION');
    await user.type(resolve.getByLabelText('Resolução'), 'Cliente satisfeito');
    await user.click(resolve.getByRole('button', { name: 'Resolver caso' }));

    expect(await resolve.findByRole('alert')).toBeTruthy();
    expect(resolve.getByRole('alert').textContent).toBe(
      'Não foi possível registrar a resolução. Tente de novo.',
    );
    expect(block('Caminho de resolução').queryByRole('alert')).toBeNull();
  });

  it('offers neither path nor resolution before anyone takes the case', () => {
    renderActions(
      buildAccount('TICKET_RESPOND', 'TICKET_CLOSE'),
      buildTicket({ status: 'SUBMITTED' }),
    );

    expect(screen.queryByRole('region', { name: 'Resolver o caso' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Encerrar o caso' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Caminho de resolução' })).toBeNull();
    expect(
      screen.getByText('O caso pode ser resolvido depois que alguém assumir o atendimento.'),
    ).toBeTruthy();
  });

  it('offers closing, and no longer resolving, once the case is resolved', () => {
    renderActions(
      buildAccount('TICKET_RESPOND', 'TICKET_CLOSE'),
      buildTicket({ status: 'RESOLVED' }),
    );

    expect(screen.queryByRole('region', { name: 'Resolver o caso' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Encerrar o caso' })).toBeTruthy();
  });

  it('hides mediation and its resolution path while the feature is off', () => {
    vi.stubEnv('VITE_MEDIATION', 'false');
    try {
      renderActions(buildAccount('TICKET_RESPOND'));

      expect(screen.queryByRole('region', { name: 'Caminho de resolução' })).toBeNull();
      const options = within(block('Resolver o caso').getByLabelText('Caminho usado'))
        .getAllByRole('option')
        .map((option) => option.getAttribute('value'));
      expect(options).toEqual(['', 'NEGOTIATION', 'OTHER']);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('confirms a closed case with a status message', async () => {
    const user = userEvent.setup();
    vi.mocked(closeTicket).mockResolvedValue(buildTicket());
    renderActions(buildAccount('TICKET_CLOSE'), buildTicket({ status: 'RESOLVED' }));

    const close = block('Encerrar o caso');
    await user.click(close.getByRole('button', { name: 'Encerrar caso' }));
    await user.click(close.getByRole('button', { name: 'Sim, encerrar' }));

    expect(await close.findByRole('status')).toBeTruthy();
    expect(close.getByRole('status').textContent).toBe('Caso encerrado.');
  });

  it.each(['IN_SERVICE', 'IN_NEGOTIATION'] as const)(
    'offers the path and resolving while %s',
    (status) => {
      renderActions(buildAccount('TICKET_RESPOND'), buildTicket({ status }));

      expect(screen.getByRole('region', { name: 'Caminho de resolução' })).toBeTruthy();
      expect(screen.getByRole('region', { name: 'Resolver o caso' })).toBeTruthy();
      expect(screen.queryByRole('region', { name: 'Encerrar o caso' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Encaminhar à mediação' })).toBeNull();
    },
  );

  it('offers neither path nor resolving while a mediation is open', () => {
    renderActions(buildAccount('TICKET_RESPOND'), buildTicket({ status: 'IN_MEDIATION' }), true);

    expect(screen.queryByRole('region', { name: 'Caminho de resolução' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Resolver o caso' })).toBeNull();
    expect(screen.getByText('Conclua a mediação para resolver o caso.')).toBeTruthy();
  });

  it('offers resolving, but no path, once the mediation is no longer open', () => {
    renderActions(buildAccount('TICKET_RESPOND'), buildTicket({ status: 'IN_MEDIATION' }), false);

    expect(screen.queryByRole('region', { name: 'Caminho de resolução' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Resolver o caso' })).toBeTruthy();
    expect(screen.queryByText('Conclua a mediação para resolver o caso.')).toBeNull();
  });

  it('holds back the conclusion while the mediations are unknown', () => {
    renderActions(
      buildAccount('TICKET_RESPOND'),
      buildTicket({ status: 'IN_MEDIATION' }),
      undefined,
    );

    expect(screen.queryByRole('region', { name: 'Resolver o caso' })).toBeNull();
  });

  it('needs the respond permission for the path and resolving', () => {
    renderActions(buildAccount('TICKET_CLOSE'));

    expect(screen.queryByRole('region', { name: 'Caminho de resolução' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Resolver o caso' })).toBeNull();
  });

  it('says a resolved case awaits closing for whoever cannot close it', () => {
    renderActions(buildAccount('TICKET_RESPOND'), buildTicket({ status: 'RESOLVED' }));

    expect(screen.getByText('Caso resolvido. Aguardando o encerramento.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Encerrar o caso' })).toBeNull();
  });

  it('renders the mediation panels between the path and the conclusion', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ResolutionSteps
          ticket={buildTicket()}
          account={buildAccount('TICKET_RESPOND')}
          openMediation={false}
          mediation={<p>painel de mediação</p>}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText('painel de mediação')).toBeTruthy();
  });
});
