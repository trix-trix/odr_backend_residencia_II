// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AccountResponse, SatisfactionResponse, TicketResponse } from '@residencia/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetCsrfToken } from '@/lib/api/client';
import { formatDateTime } from '@/lib/format';

import { TicketSatisfactionPanel } from './ticket-satisfaction-panel';

const TICKET_ID = '4a3b9d22-7c1e-4d0f-8b82-3e6a1f9c8d21';
const SURVEY_PATH = `/api/tickets/${TICKET_ID}/satisfaction`;
const ANSWERED_AT = new Date(2026, 9, 8, 11, 0).toISOString();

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

const employee: AccountResponse = {
  ...consumer,
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
  name: 'Marina Lopes',
  email: null,
  kind: 'EMPLOYEE',
  scope: 'SECTOR',
};

const pending: SatisfactionResponse = {
  ticketId: TICKET_ID,
  status: 'PENDING',
  score: null,
  comment: null,
  createdAt: new Date(2026, 9, 7, 10, 0).toISOString(),
  answeredAt: null,
};

const answered: SatisfactionResponse = {
  ...pending,
  status: 'ANSWERED',
  score: 4,
  comment: 'Resolveram rápido',
  answeredAt: ANSWERED_AT,
};

function buildTicket(status: TicketResponse['status'] = 'RESOLVED'): TicketResponse {
  return {
    id: TICKET_ID,
    trackingCode: 'K7QM-4TXP-92HD',
    type: 'RECLAMACAO',
    status,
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
    slaStatus: 'MET',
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
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const failure = (status: number) => () => json({ message: 'falhou', fieldErrors: {} }, status);

function stubServer({
  get = () => json(pending),
  post = () => json(answered),
}: { get?: () => Response; post?: () => Response } = {}) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/auth/csrf') return json({ headerName: 'x-csrf-token', token: 'token' });
    if (url === SURVEY_PATH) return init?.method === 'POST' ? post() : get();
    return failure(404)();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The bodies of the survey POSTs, in order. */
function sent(fetchMock: ReturnType<typeof stubServer>): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => init?.method === 'POST')
    .map(([, init]) => JSON.parse(String(init?.body)) as unknown);
}

function renderPanel(account: AccountResponse, ticket: TicketResponse = buildTicket()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <TicketSatisfactionPanel ticket={ticket} account={account} />
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

const submitButton = () => screen.getByRole('button', { name: 'Enviar avaliação' });
const commentField = () => screen.getByLabelText<HTMLTextAreaElement>('Comentário (opcional)');

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('TicketSatisfactionPanel', () => {
  it.each(['SUBMITTED', 'ROUTED', 'IN_SERVICE'] as const)(
    'neither fetches nor renders while the chamado is %s',
    (status) => {
      const fetchMock = stubServer();
      const { container } = renderPanel(consumer, buildTicket(status));

      expect(container.firstChild).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('renders nothing when the resolved chamado has no survey', async () => {
    const fetchMock = stubServer({ get: failure(404) });
    const { container, queryClient } = renderPanel(consumer);

    await vi.waitFor(() => expect(queryClient.isFetching()).toBe(0));
    await vi.waitFor(() => expect(container.firstChild).toBeNull());
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks for a score before sending anything', async () => {
    const fetchMock = stubServer();
    renderPanel(consumer);

    await screen.findByRole('radiogroup', { name: 'Nota' });
    await userEvent.click(submitButton());

    expect(screen.getByRole('alert').textContent).toBe('Selecione uma nota de 1 a 5.');
    expect(sent(fetchMock)).toEqual([]);
  });

  it('sends the score and trimmed comment, then shows the answer', async () => {
    const fetchMock = stubServer();
    renderPanel(consumer, buildTicket('CLOSED'));

    await userEvent.click(await screen.findByRole('radio', { name: 'Nota 4' }));
    await userEvent.type(commentField(), '  Resolveram rápido  ');
    await userEvent.click(submitButton());

    expect(await screen.findByText('Obrigado pela sua avaliação.')).toBeTruthy();
    expect(screen.getByText('4 de 5')).toBeTruthy();
    expect(screen.getByText('Resolveram rápido')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar avaliação' })).toBeNull();
    expect(sent(fetchMock)).toEqual([{ score: 4, comment: 'Resolveram rápido' }]);
  });

  it('leaves out a blank comment, choosing the score by keyboard', async () => {
    const fetchMock = stubServer({ post: () => json({ ...answered, score: 2, comment: null }) });
    renderPanel(consumer);

    const first = await screen.findByRole('radio', { name: 'Nota 1' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.type(commentField(), '   ');
    await userEvent.click(submitButton());

    expect(await screen.findByText('2 de 5')).toBeTruthy();
    expect(sent(fetchMock)).toEqual([{ score: 2 }]);
  });

  it('keeps the entered values and shows the error when sending fails', async () => {
    stubServer({ post: failure(503) });
    renderPanel(consumer);

    await userEvent.click(await screen.findByRole('radio', { name: 'Nota 3' }));
    await userEvent.type(commentField(), 'Demorou');
    await userEvent.click(submitButton());

    expect((await screen.findByRole('alert')).textContent).toContain(
      'O serviço está temporariamente indisponível.',
    );
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Nota 3' }).checked).toBe(true);
    expect(commentField().value).toBe('Demorou');
    expect(submitButton()).toHaveProperty('disabled', false);
  });

  it('shows the consumer their answer, read-only', async () => {
    stubServer({ get: () => json(answered) });
    renderPanel(consumer);

    expect(await screen.findByText('4 de 5')).toBeTruthy();
    expect(screen.getByText('Resolveram rápido')).toBeTruthy();
    expect(screen.getByText(formatDateTime(ANSWERED_AT))).toBeTruthy();
    expect(screen.getByText('Obrigado pela sua avaliação.')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('tells staff the survey awaits the consumer, with no form', async () => {
    stubServer();
    renderPanel(employee);

    expect(await screen.findByText('Aguardando resposta do consumidor.')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows staff the rating and comment', async () => {
    stubServer({ get: () => json(answered) });
    renderPanel(employee);

    const survey = within(await screen.findByRole('region', { name: 'Pesquisa de satisfação' }));
    expect(survey.getByText('4 de 5')).toBeTruthy();
    expect(survey.getByText('Resolveram rápido')).toBeTruthy();
    expect(survey.queryByRole('button')).toBeNull();
    expect(survey.queryByText('Obrigado pela sua avaliação.')).toBeNull();
  });

  it('shows a loading error and retries on "Tentar de novo"', async () => {
    let calls = 0;
    const fetchMock = stubServer({
      get: () => {
        calls += 1;
        return calls === 1 ? failure(503)() : json(pending);
      },
    });
    renderPanel(consumer);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('O serviço está temporariamente indisponível.');
    await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('radiogroup', { name: 'Nota' })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
