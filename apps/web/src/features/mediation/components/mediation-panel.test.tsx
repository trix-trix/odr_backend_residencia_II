// @vitest-environment jsdom
import type { AccountResponse, MediationResponse } from '@residencia/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  acceptMediation,
  closeMediation,
  listTicketMediations,
  refuseMediation,
} from '@/features/mediation/api';

import { MediationPanel } from './mediation-panel';

vi.mock('@/features/mediation/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/mediation/api')>()),
  listTicketMediations: vi.fn(),
  acceptMediation: vi.fn(),
  refuseMediation: vi.fn(),
  closeMediation: vi.fn(),
}));

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const MEDIATION_ID = 'a1b2c3d4-0000-4000-8000-000000000001';

const mediation: MediationResponse = {
  id: MEDIATION_ID,
  ticketId: TICKET_ID,
  mediatorId: null,
  status: 'FORWARDED',
  refusalJustification: null,
  responseDeadlineAt: new Date(2026, 9, 12, 18, 0).toISOString(),
  startedAt: null,
  closedAt: null,
  conversationId: null,
};

const staff: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  anonymous: false,
  scope: 'SECTOR',
  role: {
    id: '7d1e0a52-3b8c-4f6e-a1d9-0c2b5e7f4a18',
    code: 'MEDIATOR',
    name: 'Mediadora',
    scope: 'SECTOR',
    permissions: ['MEDIATION_CONDUCT'],
  },
  permissions: ['MEDIATION_CONDUCT'],
};

const consumer: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(cleanup);

function renderPanel(account: AccountResponse) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MediationPanel ticketId={TICKET_ID} account={account} />
    </QueryClientProvider>,
  );
}

describe('MediationPanel', () => {
  it('renders nothing when the case has no mediation', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([]);

    const { container } = renderPanel(staff);

    await waitFor(() => {
      expect(listTicketMediations).toHaveBeenCalledWith(TICKET_ID);
      expect(container.innerHTML).toBe('');
    });
  });

  it('shows the status, the deadline and that no mediator is set', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([mediation]);

    renderPanel(consumer);

    expect(await screen.findByText('Aguardando mediador')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Mediação' })).toBeTruthy();
    expect(screen.getByText('Mediador não definido')).toBeTruthy();
    expect(screen.getByText(/^Prazo de resposta: 12\/10\/2026 18:00/)).toBeTruthy();
  });

  it('lets a mediator accept a forwarded mediation', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([mediation]);
    vi.mocked(acceptMediation).mockResolvedValue(mediation);
    const user = userEvent.setup();

    renderPanel(staff);
    await user.click(await screen.findByRole('button', { name: 'Aceitar mediação' }));

    expect(vi.mocked(acceptMediation).mock.calls[0]).toEqual([MEDIATION_ID]);
    expect((await screen.findByRole('status')).textContent).toBe('Mediação aceita.');
  });

  it('requires a justification before refusing and sends the trimmed text', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([mediation]);
    vi.mocked(refuseMediation).mockResolvedValue({
      ...mediation,
      status: 'REFUSED',
      refusalJustification: 'Sem vínculo com o caso',
    });
    const user = userEvent.setup();

    renderPanel(staff);
    await user.click(await screen.findByRole('button', { name: 'Recusar mediação' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar recusa' }));

    expect(screen.getByRole('alert').textContent).toBe('Preencha este campo.');
    expect(refuseMediation).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Justificativa da recusa'), 'Sem vínculo com o caso');
    await user.click(screen.getByRole('button', { name: 'Confirmar recusa' }));

    expect(vi.mocked(refuseMediation).mock.calls[0]).toEqual([
      MEDIATION_ID,
      { justification: 'Sem vínculo com o caso' },
    ]);
    expect((await screen.findByRole('status')).textContent).toBe('Mediação recusada.');
  });

  it('shows no action buttons to an account without MEDIATION_CONDUCT', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([mediation]);

    renderPanel(consumer);

    expect(await screen.findByText('Aguardando mediador')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('asks for confirmation before closing with an agreement', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([
      { ...mediation, status: 'IN_PROGRESS', mediatorId: staff.id },
    ]);
    vi.mocked(closeMediation).mockResolvedValue({ ...mediation, status: 'CLOSED' });
    const user = userEvent.setup();

    renderPanel(staff);
    await user.click(await screen.findByRole('button', { name: 'Encerrar com acordo' }));
    expect(screen.getByText('Confirmar?')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(closeMediation).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Encerrar com acordo' }));
    await user.click(screen.getByRole('button', { name: 'Sim' }));

    expect(vi.mocked(closeMediation).mock.calls[0]).toEqual([
      MEDIATION_ID,
      { outcome: 'AGREEMENT' },
    ]);
    expect((await screen.findByRole('status')).textContent).toBe('Mediação encerrada.');
  });

  it('closes without agreement after confirmation', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([
      { ...mediation, status: 'AGREEMENT_PENDING', mediatorId: staff.id },
    ]);
    vi.mocked(closeMediation).mockResolvedValue({ ...mediation, status: 'CLOSED' });
    const user = userEvent.setup();

    renderPanel(staff);
    await user.click(await screen.findByRole('button', { name: 'Encerrar sem acordo' }));
    await user.click(screen.getByRole('button', { name: 'Sim' }));

    expect(vi.mocked(closeMediation).mock.calls[0]).toEqual([
      MEDIATION_ID,
      { outcome: 'NO_AGREEMENT' },
    ]);
  });

  it('shows a refused justification as plain text and no actions', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([
      {
        ...mediation,
        status: 'REFUSED',
        mediatorId: staff.id,
        refusalJustification: '<b>x</b>',
      },
    ]);

    const { container } = renderPanel(staff);

    expect(await screen.findByText('Motivo da recusa:')).toBeTruthy();
    expect(screen.getByText('<b>x</b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('shows the list error and retries the request', async () => {
    vi.mocked(listTicketMediations)
      .mockRejectedValueOnce(new Error('falha de rede'))
      .mockResolvedValueOnce([mediation]);
    const user = userEvent.setup();

    renderPanel(consumer);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não foi possível carregar a mediação. Use o botão Tentar de novo.',
    );
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('Aguardando mediador')).toBeTruthy();
    expect(listTicketMediations).toHaveBeenCalledTimes(2);
  });

  it('shows an action error inside the mediation block', async () => {
    vi.mocked(listTicketMediations).mockResolvedValue([mediation]);
    vi.mocked(acceptMediation).mockRejectedValue(
      Object.assign(new Error('estado'), { status: 409, code: 'INVALID_STATE' }),
    );
    const user = userEvent.setup();

    renderPanel(staff);
    await user.click(await screen.findByRole('button', { name: 'Aceitar mediação' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Essa ação não é possível no estado atual. Atualize a página e tente de novo.',
    );
    expect(screen.queryByRole('status')).toBeNull();
  });
});
