// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  DashboardResponse,
  TicketSummary,
  TicketStatus,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { formatDuration, formatPercent } from '@/features/reports/format';
import { formatDateTime } from '@/lib/format';
import { ticketStatusLabels } from '@/lib/labels';
import { createAppRouter } from '@/router';

const conta: AccountResponse = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Ana Souza',
  email: 'ana@exemplo.com',
  kind: 'CONSUMER',
  anonymous: false,
  scope: 'SELF',
  role: null,
  permissions: [],
};

const EMPLOYEE_ID = '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
const CATEGORY_ID = '7a682a12-99b3-41b1-b940-186df0bca7a1';
const recentTickets: TicketSummary[] = [
  {
    id: 'b158f40f-4c38-4e14-998a-7d8c4a6f2541',
    trackingCode: 'ABCD-EFGH-IJKL',
    type: 'RECLAMACAO',
    status: 'IN_SERVICE',
    priority: 'HIGH',
    problem: 'Produto com defeito',
    categoryId: CATEGORY_ID,
    categoryName: 'Produto',
    sectorId: null,
    assigneeId: EMPLOYEE_ID,
    createdAt: '2026-11-17T10:00:00.000Z',
    updatedAt: '2026-11-18T09:00:00.000Z',
    firstResponseDueAt: '2026-11-27T10:00:00.000Z',
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
  },
  {
    id: '64cad4af-0609-4a7c-aaef-2a397edbf3f2',
    trackingCode: 'MNOP-QRST-UVWX',
    type: 'RECLAMACAO',
    status: 'IN_MEDIATION',
    priority: null,
    problem: 'Cobrança indevida',
    categoryId: CATEGORY_ID,
    categoryName: 'Financeiro',
    sectorId: null,
    assigneeId: EMPLOYEE_ID,
    createdAt: '2026-11-16T10:00:00.000Z',
    updatedAt: '2026-11-18T08:00:00.000Z',
    firstResponseDueAt: '2026-11-26T10:00:00.000Z',
    firstRespondedAt: null,
    consumerReplyDueAt: null,
    slaStatus: 'ON_TRACK',
  },
];

const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

/** A staff account; the home page follows its permissions, not its role. */
function equipe(permissions: AccountResponse['permissions']): AuthSessionResponse {
  return {
    authenticated: true,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
    account: {
      id: EMPLOYEE_ID,
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      anonymous: false,
      scope: 'SECTOR',
      role: {
        id: '0d6f3a2e-4b1c-4e8a-8f2d-9c7e1a5b3f60',
        code: 'MEDIATOR',
        name: 'Mediadora',
        scope: 'SECTOR',
        permissions,
      },
      permissions,
    },
  };
}

interface HomeApiOptions {
  recent?: TicketSummary[];
  total?: number;
  statusCounts?: Partial<Record<TicketStatus, number>>;
  failStatusOnce?: TicketStatus;
  failRecentOnce?: boolean;
  dashboard?: DashboardResponse;
}

const emptyDashboard: DashboardResponse = {
  total: 0,
  byStatus: [],
  byType: [],
  byCategory: [],
  bySector: [],
  byResolutionPath: [],
  avgResponseTimeSeconds: null,
  agreementRate: null,
  satisfaction: { responses: 0, average: null, distribution: [] },
};

function reportCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([input]) => String(input).startsWith('/api/reports'));
}

const consumidor: AuthSessionResponse = {
  authenticated: true,
  account: conta,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const anonimo: AuthSessionResponse = {
  ...consumidor,
  account: { ...conta, name: null, email: null, anonymous: true },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderHome(sessao: AuthSessionResponse, options: HomeApiOptions = {}) {
  let failedStatus = false;
  let failedRecent = false;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    if (url.pathname === '/api/auth/session') return json(sessao);
    if (url.pathname === '/api/notifications/unread-count') return json({ count: 0 });
    if (url.pathname === '/api/notifications')
      return json({ data: [], pagination: { page: 1, pageSize: 5, total: 0, totalPages: 0 } });
    if (url.pathname === '/api/reports/dashboard' && options.dashboard)
      return json(options.dashboard);
    if (url.pathname === '/api/tickets') {
      const status = url.searchParams.get('status') as TicketStatus | null;
      if (status === options.failStatusOnce && !failedStatus) {
        failedStatus = true;
        return json({ message: 'Falha temporária.' }, 500);
      }
      if (status === null && options.failRecentOnce && !failedRecent) {
        failedRecent = true;
        return json({ message: 'Falha temporária.' }, 500);
      }
      const page = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      const total = status
        ? (options.statusCounts?.[status] ?? 0)
        : (options.total ?? options.recent?.length ?? 0);
      return json({
        data: status ? [] : (options.recent ?? []),
        pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('HomePage', () => {
  it('shows a skeleton, not the content, while the session is loading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const main = await screen.findByRole('main');
    expect(main.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('says so, and retries, when the session cannot be loaded', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    const main = within(await screen.findByRole('main'));
    expect(await main.findByRole('alert')).toBeTruthy();
    expect(main.queryByRole('status')).toBeNull();
    const before = fetchMock.mock.calls.length;
    await userEvent.click(main.getByRole('button', { name: 'Tentar de novo' }));
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(before));
  });

  it('invites a visitor to register a complaint, track it, or sign in', async () => {
    renderHome(visitante);

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Como podemos ajudar você hoje?' }),
    ).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Registrar reclamação' }).getAttribute('href')).toBe(
      '/anonimo',
    );
    expect(main.getByRole('link', { name: 'Informar código de acesso' }).getAttribute('href')).toBe(
      '/chave',
    );
    expect(main.getByRole('link', { name: 'Entrar' }).getAttribute('href')).toBe('/entrar');
    expect(main.getByRole('link', { name: 'Criar conta' }).getAttribute('href')).toBe('/cadastro');
  });

  it('greets a signed-in consumer and derives the four metrics from API totals including complaints and reports', async () => {
    const fetchMock = renderHome(
      {
        authenticated: true,
        account: conta,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      },
      {
        total: 28,
        recent: [recentTickets[0]!, { ...recentTickets[1]!, type: 'DENUNCIA' }],
        statusCounts: {
          SUBMITTED: 3,
          ROUTED: 2,
          IN_SERVICE: 4,
          IN_NEGOTIATION: 1,
          IN_MEDIATION: 2,
          RESOLVED: 9,
          CLOSED: 7,
        },
      },
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' })).toBeTruthy();
    const metrics = within(screen.getByRole('region', { name: 'Indicadores de atendimentos' }));
    expect(await metrics.findByRole('link', { name: '28 Total de atendimentos' })).toBeTruthy();
    expect(await metrics.findByRole('link', { name: '12 Em andamento' })).toBeTruthy();
    expect(await metrics.findByRole('link', { name: '9 Resolvidos' })).toBeTruthy();
    expect(await metrics.findByRole('link', { name: '7 Encerrados' })).toBeTruthy();
    expect(await screen.findByText(recentTickets[1]!.problem)).toBeTruthy();
    const reads = fetchMock.mock.calls.map(([url]) => String(url));
    expect(
      reads.filter((url) => url.startsWith('/api/tickets?')).every((url) => !url.includes('type=')),
    ).toBe(true);
    expect(
      reads.filter((url) => url.includes('pageSize=1') && url.includes('status=')),
    ).toHaveLength(7);
  });

  it('offers the complaint list and the new complaint form to a signed-in consumer', async () => {
    renderHome({
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Ver todos os atendimentos' }).getAttribute('href')).toBe(
      '/reclamacoes',
    );
    expect(main.getByRole('link', { name: 'Registrar nova reclamação' }).getAttribute('href')).toBe(
      '/reclamacoes/nova',
    );
  });

  it('labels an anonymous account without tickets as anonymous access with a new-complaint card', async () => {
    renderHome(
      {
        authenticated: true,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
        account: { ...conta, name: null, email: null, anonymous: true },
      },
      { recent: [] },
    );

    expect(await screen.findByRole('heading', { level: 1, name: 'Acesso anônimo' })).toBeTruthy();
    const main = within(screen.getByRole('main'));
    expect(await main.findByRole('link', { name: 'Registrar nova reclamação' })).toBeTruthy();
    expect(main.getByRole('link', { name: 'Ver minha reclamação' }).getAttribute('href')).toBe(
      '/reclamacoes',
    );
  });

  it('points an anonymous account with a filed ticket straight to that case and hides Nova reclamação', async () => {
    renderHome(
      {
        authenticated: true,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
        account: { ...conta, name: null, email: null, anonymous: true },
      },
      { recent: [recentTickets[0]!] },
    );

    await screen.findByRole('heading', { level: 1, name: 'Acesso anônimo' });
    const main = within(screen.getByRole('main'));
    const link = await main.findByRole('link', { name: 'Abrir minha reclamação' });
    expect(link.getAttribute('href')).toBe(`/reclamacoes/${recentTickets[0]!.id}`);
    expect(await main.findByText(recentTickets[0]!.trackingCode)).toBeTruthy();
    expect(main.queryByRole('link', { name: 'Registrar nova reclamação' })).toBeNull();
  });

  it('does not link to the prototype', async () => {
    renderHome(visitante);

    await screen.findByRole('heading', { level: 1, name: 'Como podemos ajudar você hoje?' });
    expect(screen.queryByRole('link', { name: 'Ver protótipo (demonstração)' })).toBeNull();
  });

  it('offers the staff queue to an employee who views all tickets, and no complaint links', async () => {
    const fetchMock = renderHome(equipe(['TICKET_VIEW_ALL']), { total: 23, recent: recentTickets });

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('heading', { name: 'Atendimentos recentes' })).toBeTruthy();
    expect(await main.findByText('23')).toBeTruthy();
    const reads = fetchMock.mock.calls
      .map(([url]) => new URL(String(url), 'http://localhost'))
      .filter(({ pathname }) => pathname === '/api/tickets');
    expect(reads).toHaveLength(4);
    expect(reads.every(({ searchParams }) => !searchParams.has('assigneeId'))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).startsWith('/api/reports'))).toBe(
      false,
    );
    expect(main.getByRole('link', { name: 'Ver todos' }).getAttribute('href')).toBe(
      '/atendimentos',
    );
    expect(main.queryByRole('link', { name: 'Ver minhas reclamações' })).toBeNull();
    expect(main.queryByRole('link', { name: 'Registrar nova reclamação' })).toBeNull();
  });

  it('shows real status counts and recent assigned tickets from the filtered ticket API', async () => {
    const fetchMock = renderHome(equipe(['TICKET_VIEW_ASSIGNED']), {
      recent: recentTickets,
      statusCounts: { IN_SERVICE: 4, IN_MEDIATION: 2 },
    });

    const main = within(await screen.findByRole('main'));
    await main.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const summary = within(await main.findByRole('region', { name: 'Resumo dos atendimentos' }));
    expect(summary.getByRole('heading', { name: 'Em atendimento' })).toBeTruthy();
    expect(
      await within(
        summary.getByRole('heading', { name: 'Em atendimento' }).closest('article')!,
      ).findByText('4'),
    ).toBeTruthy();
    expect(summary.getByRole('heading', { name: 'Em mediação' })).toBeTruthy();
    expect(
      await within(
        summary.getByRole('heading', { name: 'Em mediação' }).closest('article')!,
      ).findByText('2'),
    ).toBeTruthy();
    expect(await main.findByText('Produto com defeito')).toBeTruthy();
    expect(main.getByText(/Cobrança indevida/)).toBeTruthy();
    expect(main.getAllByText('ABCD-EFGH-IJKL').length).toBeGreaterThan(0);
    expect(main.getByText(formatDateTime(recentTickets[0].updatedAt))).toBeTruthy();
    const ticketLink = main.getByRole('link', {
      name: 'Abrir atendimento ABCD-EFGH-IJKL: Produto com defeito',
    });
    expect(within(ticketLink).getByText(ticketStatusLabels.IN_SERVICE)).toBeTruthy();
    expect(ticketLink.getAttribute('href')).toBe(`/reclamacoes/${recentTickets[0].id}`);
    expect(main.queryByText('Concluídos hoje')).toBeNull();
    expect(main.queryByText('Conversas recentes')).toBeNull();
    expect(main.getByText('Atendimentos atribuídos a você')).toBeTruthy();

    const ticketRequests = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), 'http://localhost'))
      .filter((url) => url.pathname === '/api/tickets');
    expect(ticketRequests).toHaveLength(4);
    expect(ticketRequests.every((url) => url.searchParams.get('assigneeId') === EMPLOYEE_ID)).toBe(
      true,
    );
    expect(
      ticketRequests.some(
        (url) =>
          url.searchParams.get('pageSize') === '5' &&
          url.searchParams.get('sort') === '-updatedAt' &&
          url.searchParams.get('status') === null,
      ),
    ).toBe(true);
    expect(ticketRequests.map((url) => url.searchParams.get('status'))).toEqual(
      expect.arrayContaining(['IN_SERVICE', 'IN_MEDIATION']),
    );
  });

  it('retries a failed status count without losing the dashboard', async () => {
    const fetchMock = renderHome(equipe(['TICKET_VIEW_ASSIGNED']), {
      statusCounts: { IN_SERVICE: 3 },
      failStatusOnce: 'IN_SERVICE',
    });

    const metric = (await screen.findByRole('heading', { name: 'Em atendimento' })).closest(
      'article',
    )!;
    await userEvent.click(await within(metric).findByRole('button', { name: 'Tentar de novo' }));
    expect(await within(metric).findByText('3')).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(
        ([input]) =>
          String(input).includes('/api/tickets?') && String(input).includes('status=IN_SERVICE'),
      ),
    ).toHaveLength(2);
  });

  it('preserves the recent-ticket retry state and shows an empty state when no tickets exist', async () => {
    const fetchMock = renderHome(equipe(['TICKET_VIEW_ASSIGNED']), {
      failRecentOnce: true,
    });

    const alert = await screen.findByRole('alert');
    await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Você não tem atendimentos atribuídos.')).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(
        ([input]) => new URL(String(input), 'http://localhost').pathname === '/api/tickets',
      ),
    ).toHaveLength(5);
  });

  it('offers the mediations to an employee who conducts them', async () => {
    renderHome(equipe(['MEDIATION_CONDUCT']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Abrir mediações' }).getAttribute('href')).toBe(
      '/mediacoes',
    );
    expect(main.queryByRole('link', { name: 'Abrir atendimentos' })).toBeNull();
  });

  it('keeps notifications available to an employee without queue or administration permissions', async () => {
    const fetchMock = renderHome(equipe([]));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.queryByRole('region', { name: 'Atalhos de trabalho' })).toBeNull();
    expect(main.queryByRole('region', { name: 'Resumo dos atendimentos' })).toBeNull();
    expect(fetchMock.mock.calls.some(([input]) => String(input).startsWith('/api/tickets'))).toBe(
      false,
    );
  });

  it('offers the administration card to an employee with an administration permission', async () => {
    renderHome(equipe(['INSTALLATION_CONFIGURE']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.getByText('Acesse as configurações disponíveis para o seu perfil.')).toBeTruthy();
    expect(main.getByRole('link', { name: 'Abrir administração' }).getAttribute('href')).toBe(
      '/administracao',
    );
  });

  it('does not offer the administration card to a consumer', async () => {
    renderHome({
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    await screen.findByRole('heading', { level: 1, name: 'Olá, Ana' });
    expect(screen.queryByRole('link', { name: 'Abrir administração' })).toBeNull();
  });

  it('offers the reports card to an employee with REPORT_VIEW', async () => {
    renderHome(equipe(['REPORT_VIEW']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Abrir relatórios' }).getAttribute('href')).toBe(
      '/relatorios',
    );
  });

  it('offers a quick link to reports in the staff dashboard when REPORT_VIEW is present', async () => {
    renderHome(equipe(['TICKET_VIEW_ASSIGNED', 'REPORT_VIEW']));

    await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
    const main = within(screen.getByRole('main'));
    expect(main.getByRole('link', { name: 'Abrir relatórios' }).getAttribute('href')).toBe(
      '/relatorios',
    );
  });
});

describe('HomePage dashboards', () => {
  it('shows the real status distribution of a consumer with tickets', async () => {
    renderHome(consumidor, {
      total: 5,
      recent: recentTickets,
      statusCounts: { IN_SERVICE: 2, IN_MEDIATION: 1, RESOLVED: 2 },
    });

    const figure = within((await screen.findByText('Distribuição por situação')).closest('figure')!);
    const items = figure.getAllByRole('listitem').map((item) => item.textContent);
    expect(items).toEqual([
      `${ticketStatusLabels.IN_SERVICE}2`,
      `${ticketStatusLabels.IN_MEDIATION}1`,
      `${ticketStatusLabels.RESOLVED}2`,
    ]);
  });

  it('shows zero metrics, no distribution and the empty state to a consumer without tickets', async () => {
    renderHome(consumidor, { recent: [] });

    const metrics = within(await screen.findByRole('region', { name: 'Indicadores de atendimentos' }));
    expect(await metrics.findByRole('link', { name: '0 Total de atendimentos' })).toBeTruthy();
    expect(await metrics.findByRole('link', { name: '0 Encerrados' })).toBeTruthy();
    expect(await screen.findByText('Seu primeiro atendimento começa aqui')).toBeTruthy();
    expect(screen.queryByText('Distribuição por situação')).toBeNull();
  });

  it('gives an anonymous access a focused page without the status counts', async () => {
    const fetchMock = renderHome(anonimo, { recent: [] });

    await screen.findByRole('heading', { level: 1, name: 'Acesso anônimo' });
    expect(await screen.findByText('Nenhuma reclamação registrada ainda')).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Como acompanhar' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Indicadores de atendimentos' })).toBeNull();
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('status='))).toBe(false);
  });

  it('never calls the reports endpoint for staff without REPORT_VIEW', async () => {
    for (const permissions of [
      ['TICKET_VIEW_ASSIGNED'],
      ['TICKET_VIEW_ALL', 'TICKET_ASSIGN', 'MEDIATION_CONDUCT', 'INSTALLATION_CONFIGURE'],
      [],
    ] as AccountResponse['permissions'][]) {
      const fetchMock = renderHome(equipe(permissions), { dashboard: emptyDashboard });
      await screen.findByRole('heading', { level: 1, name: 'Olá, Marina!' });
      await screen.findByRole('heading', { name: 'Notificações recentes' });
      expect(screen.queryByRole('heading', { name: 'Visão analítica' })).toBeNull();
      expect(reportCalls(fetchMock)).toHaveLength(0);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it('adds the report analytics to the dashboard of staff with REPORT_VIEW', async () => {
    const fetchMock = renderHome(equipe(['TICKET_VIEW_ALL', 'REPORT_VIEW']), {
      recent: recentTickets,
      dashboard: {
        ...emptyDashboard,
        total: 7,
        byStatus: [
          { status: 'RESOLVED', count: 3 },
          { status: 'SUBMITTED', count: 4 },
        ],
        avgResponseTimeSeconds: 5400,
        agreementRate: 0.5,
        satisfaction: { responses: 2, average: 4.5, distribution: [] },
      },
    });

    const insights = within(
      (await screen.findByRole('heading', { name: 'Visão analítica' })).closest('section')!,
    );
    expect(await insights.findByText(formatPercent(0.5))).toBeTruthy();
    expect(insights.getByText(formatDuration(5400))).toBeTruthy();
    expect(insights.getByRole('heading', { name: 'Chamados por situação' })).toBeTruthy();
    expect(insights.getByText(ticketStatusLabels.SUBMITTED)).toBeTruthy();
    expect(insights.getByText(ticketStatusLabels.RESOLVED)).toBeTruthy();
    expect(insights.getByRole('link', { name: 'Ver relatórios' }).getAttribute('href')).toBe(
      '/relatorios',
    );
    expect(reportCalls(fetchMock)).toHaveLength(1);
    expect(String(reportCalls(fetchMock)[0]![0])).toBe('/api/reports/dashboard');
  });

  it('shows the empty analytics state and keeps the shortcuts for staff with REPORT_VIEW only', async () => {
    renderHome(equipe(['REPORT_VIEW']), { dashboard: emptyDashboard });

    await screen.findByRole('heading', { name: 'Visão analítica' });
    expect(await screen.findByText('Sem dados no período.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Notificações recentes' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Abrir relatórios' }).getAttribute('href')).toBe(
      '/relatorios',
    );
  });
});
