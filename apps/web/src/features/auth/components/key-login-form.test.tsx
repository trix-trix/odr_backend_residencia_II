// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, TicketResponse } from '@residencia/contracts';

import { loginWithKey } from '@/features/auth/api';
import { getTicketByTrackingCode } from '@/features/tickets/api';
import { ApiRequestError } from '@/lib/api/client';

import { KeyLoginForm } from './key-login-form';

vi.mock('@/features/auth/api', () => ({
  loginWithKey: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  registerAnonymous: vi.fn(),
  fetchSession: vi.fn(),
  fetchMe: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('@/features/tickets/api', () => ({
  getTicketByTrackingCode: vi.fn(),
}));

const HELP =
  'Informe o código recebido ao registrar sua reclamação. Por segurança, não é possível recuperar um código perdido.';
const NOT_FOUND =
  'Código não encontrado. Confira os caracteres. Por segurança, não é possível recuperar um código perdido.';

const TICKET_ID = '7c4e9d20-1a2b-4c3d-9e8f-0a1b2c3d4e5f';

const ticket: TicketResponse = {
  id: TICKET_ID,
  trackingCode: 'K7QM-4TXP-92HD',
  type: 'RECLAMACAO',
  status: 'SUBMITTED',
  priority: null,
  problem: 'Cobrança duplicada',
  categoryId: '6b1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f',
  categoryName: 'Cobrança',
  sectorId: null,
  assigneeId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  firstResponseDueAt: '2026-01-11T00:00:00.000Z',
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
};

const account: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: null,
  email: null,
  kind: 'CONSUMER',
  anonymous: true,
  scope: 'SELF',
  role: null,
  permissions: [],
};

function renderForm(onSuccess = vi.fn()) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  render(<KeyLoginForm onSuccess={onSuccess} />, { wrapper });
  return { onSuccess };
}

function submitButton() {
  return screen.getByRole('button', { name: /Acessar meu caso|Verificando/ });
}

beforeEach(() => {
  vi.mocked(loginWithKey).mockReset();
  vi.mocked(getTicketByTrackingCode).mockReset();
});

afterEach(cleanup);

describe('KeyLoginForm', () => {
  it('shows a single code field, required validation, and does not call the API when submitted empty', async () => {
    renderForm();
    expect(screen.queryByLabelText(/opcional/i)).toBeNull();
    await userEvent.click(submitButton());

    expect(await screen.findByText('Preencha este campo.')).toBeTruthy();
    expect(loginWithKey).not.toHaveBeenCalled();
  });

  it('signs in with the tracking code, resolves the ticket id, and reports both', async () => {
    vi.mocked(loginWithKey).mockResolvedValue(account);
    vi.mocked(getTicketByTrackingCode).mockResolvedValue(ticket);
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Código de acompanhamento'), 'k7qm-4txp-92hd');
    await userEvent.click(submitButton());

    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(account, TICKET_ID));
    // TanStack passes the mutation context as a second argument.
    expect(loginWithKey).toHaveBeenCalledWith({ key: 'k7qm-4txp-92hd' }, expect.anything());
    expect(getTicketByTrackingCode).toHaveBeenCalledWith('K7QM-4TXP-92HD');
  });

  it('passes notFoundCode when lookup returns 404 after authentication', async () => {
    vi.mocked(loginWithKey).mockResolvedValue(account);
    vi.mocked(getTicketByTrackingCode).mockRejectedValue(
      new ApiRequestError(404, { message: 'not found', fieldErrors: {} }, 'not found'),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Código de acompanhamento'), 'K7QM-4TXP-92HD');
    await userEvent.click(submitButton());

    await waitFor(() =>
      expect(onSuccess).toHaveBeenCalledWith(account, undefined, 'K7QM-4TXP-92HD'),
    );
  });

  it('shows the same message for an unknown code and does not sign in or look up the ticket', async () => {
    vi.mocked(loginWithKey).mockRejectedValue(
      new ApiRequestError(401, { message: 'x', fieldErrors: {}, code: 'INVALID_ACCESS_KEY' }, 'x'),
    );
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Código de acompanhamento'), 'wrong-code');
    await userEvent.click(submitButton());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(NOT_FOUND);
    expect(getTicketByTrackingCode).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('keeps the recovery warning visible before any submission', () => {
    renderForm();

    const help = screen.getByText(HELP);
    expect(help).toBeTruthy();
    expect(
      screen.getByLabelText('Código de acompanhamento').getAttribute('aria-describedby'),
    ).toContain(help.id);
  });

  it('disables the button and shows progress while the request is pending', async () => {
    let resolveLogin: (value: AccountResponse) => void = () => {};
    vi.mocked(loginWithKey).mockReturnValue(
      new Promise<AccountResponse>((resolve) => {
        resolveLogin = resolve;
      }),
    );
    vi.mocked(getTicketByTrackingCode).mockResolvedValue(ticket);
    const { onSuccess } = renderForm();

    await userEvent.type(screen.getByLabelText('Código de acompanhamento'), 'K7QM-4TXP-92HD');
    await userEvent.click(submitButton());

    const pending = await screen.findByRole('button', { name: 'Verificando…' });
    expect((pending as HTMLButtonElement).disabled).toBe(true);

    resolveLogin(account);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledWith(account, TICKET_ID));
  });
});
