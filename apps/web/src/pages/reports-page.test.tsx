// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccessScope,
  AccountResponse,
  AuthSessionResponse,
  DashboardResponse,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

function makeSession(
  permissions: AccountResponse['permissions'],
  scope: AccessScope = 'INSTALLATION',
): AuthSessionResponse {
  return {
    authenticated: true,
    company: { slug: 'acme', name: 'Acme' },
    staffSignIn: 'NONE',
    account: {
      id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
      name: 'Marina Lopes',
      email: null,
      kind: 'EMPLOYEE',
      anonymous: false,
      scope,
      role: {
        id: '0d6e2f1a-3b4c-4d5e-8f70-1a2b3c4d5e6f',
        code: scope === 'INSTALLATION' ? 'ADMIN' : 'MANAGER',
        name: scope === 'INSTALLATION' ? 'Administradora' : 'Gerente',
        scope,
        permissions,
      },
      permissions,
    },
  };
}

const visitorSession: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const sampleDashboard: DashboardResponse = {
  total: 15,
  byStatus: [
    { status: 'RESOLVED', count: 5 },
    { status: 'SUBMITTED', count: 4 },
    { status: 'IN_SERVICE', count: 6 },
  ],
  byType: [
    { type: 'RECLAMACAO', count: 12 },
    { type: 'DENUNCIA', count: 3 },
  ],
  byCategory: [
    { categoryId: '11111111-1111-4111-8111-111111111111', categoryName: 'Entrega', count: 4 },
    { categoryId: '22222222-2222-4222-8222-222222222222', categoryName: 'Cobrança', count: 11 },
  ],
  bySector: [
    { sectorId: null, sectorName: null, count: 2 },
    { sectorId: '33333333-3333-4333-8333-333333333333', sectorName: 'Financeiro', count: 9 },
    { sectorId: '44444444-4444-4444-8444-444444444444', sectorName: 'Logística', count: 4 },
  ],
  byResolutionPath: [
    { resolutionPath: 'NEGOTIATION', count: 7 },
    { resolutionPath: 'MEDIATION', count: 3 },
  ],
  avgResponseTimeSeconds: 8100,
  agreementRate: 0.75,
  satisfaction: {
    responses: 4,
    average: 4.25,
    distribution: [
      { score: 3, count: 1 },
      { score: 5, count: 3 },
    ],
  },
};

const emptyDashboard: DashboardResponse = {
  total: 0,
  byStatus: [],
  byType: [],
  byCategory: [],
  bySector: [],
  byResolutionPath: [],
  avgResponseTimeSeconds: null,
  agreementRate: null,
  satisfaction: {
    responses: 0,
    average: null,
    distribution: [],
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderReports(
  session: AuthSessionResponse,
  dashboardResponder: (url: URL) => Response = () => json(sampleDashboard),
  exportResponder?: (url: URL) => Response,
) {
  const reportCalls: URL[] = [];
  const exportCalls: URL[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/auth/session') return json(session);
      if (url.pathname === '/api/notifications/unread-count') return json({ count: 0 });
      if (url.pathname === '/api/reports/dashboard') {
        reportCalls.push(url);
        return dashboardResponder(url);
      }
      if (url.pathname === '/api/reports/export') {
        exportCalls.push(url);
        return (
          exportResponder?.(url) ??
          new Response('\uFEFFtrackingCode,type\r\nABCD-EFGH-IJKL,RECLAMACAO\r\n', {
            status: 200,
            headers: { 'Content-Type': 'text/csv; charset=utf-8' },
          })
        );
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/relatorios'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, reportCalls, exportCalls };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('ReportsPage', () => {
  it('redirects an account without REPORT_VIEW back to home without calling the reports API', async () => {
    const { router, reportCalls } = renderReports(makeSession(['TICKET_VIEW_ASSIGNED'], 'SECTOR'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(reportCalls).toHaveLength(0);
  });

  it('redirects a visitor without a session to sign in', async () => {
    const { router, reportCalls } = renderReports(visitorSession);

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
    expect(reportCalls).toHaveLength(0);
  });

  it('renders KPI cards and all six breakdowns with sorted lists and full 1–5 satisfaction scores', async () => {
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'));

    expect(await screen.findByRole('heading', { level: 1, name: 'Relatórios' })).toBeTruthy();
    expect(screen.getByText('Indicadores gerais de toda a empresa.')).toBeTruthy();

    const kpis = within(await screen.findByRole('region', { name: 'Indicadores principais' }));
    expect(kpis.getByText('Total de chamados')).toBeTruthy();
    expect(kpis.getByText('15')).toBeTruthy();
    expect(kpis.getByText('Tempo médio de 1ª resposta')).toBeTruthy();
    expect(kpis.getByText('2 h 15 min')).toBeTruthy();
    expect(kpis.getByText('Taxa de acordo')).toBeTruthy();
    expect(kpis.getByText('75,0%')).toBeTruthy();
    expect(kpis.getByText('Satisfação média')).toBeTruthy();
    expect(kpis.getByText('4,3 / 5')).toBeTruthy();
    expect(kpis.getByText('4 avaliações')).toBeTruthy();
    const rating = kpis.getByText('4,3 / 5').parentElement!;
    const fills = Array.from(rating.querySelectorAll<SVGSVGElement>('svg.fill-current'));
    expect(fills.map((star) => star.style.clipPath.match(/([\d.]+)%/)?.[1])).toEqual([
      '0',
      '0',
      '0',
      '0',
      '75',
    ]);
    expect(fills[4]?.closest('[aria-hidden="true"]')).toBeTruthy();

    const details = within(screen.getByRole('region', { name: 'Detalhamento dos indicadores' }));
    expect(details.getByRole('heading', { name: 'Chamados por situação' })).toBeTruthy();
    expect(details.getByText('Registrado')).toBeTruthy();
    expect(details.getByText('Em atendimento')).toBeTruthy();
    expect(details.getByText('Resolvido')).toBeTruthy();

    expect(details.getByRole('heading', { name: 'Chamados por tipo' })).toBeTruthy();
    expect(details.getByText('Reclamação')).toBeTruthy();
    expect(details.getByText('Denúncia')).toBeTruthy();

    const categoryCard = details
      .getByRole('heading', { name: 'Chamados por categoria' })
      .closest('[data-slot="card"]') as HTMLElement;
    const categoryItems = within(categoryCard).getAllByRole('listitem');
    expect(categoryItems[0]?.textContent).toContain('Cobrança');
    expect(categoryItems[1]?.textContent).toContain('Entrega');

    const sectorCard = details
      .getByRole('heading', { name: 'Chamados por setor' })
      .closest('[data-slot="card"]') as HTMLElement;
    const sectorItems = within(sectorCard).getAllByRole('listitem');
    expect(sectorItems[0]?.textContent).toContain('Financeiro');
    expect(sectorItems[1]?.textContent).toContain('Logística');
    expect(sectorItems[2]?.textContent).toContain('Sem setor');

    expect(details.getByRole('heading', { name: 'Caminho de resolução' })).toBeTruthy();
    expect(details.getByText('Negociação')).toBeTruthy();
    expect(details.getByText('Mediação')).toBeTruthy();

    const satisfactionCard = details
      .getByRole('heading', { name: 'Distribuição da satisfação' })
      .closest('[data-slot="card"]') as HTMLElement;
    const scoreItems = within(satisfactionCard).getAllByRole('listitem');
    expect(scoreItems).toHaveLength(5);
    expect(scoreItems[0]?.textContent).toContain('Nota 1');
    expect(scoreItems[0]?.textContent).toContain('0 (0%)');
    expect(scoreItems[2]?.textContent).toContain('Nota 3');
    expect(scoreItems[2]?.textContent).toContain('1 (25%)');
    expect(scoreItems[4]?.textContent).toContain('Nota 5');
    expect(scoreItems[4]?.textContent).toContain('3 (75%)');
  });

  it('shows the sector-scoped subtitle when the caller is not installation-scoped', async () => {
    renderReports(makeSession(['REPORT_VIEW'], 'SECTOR'));

    expect(await screen.findByText('Indicadores restritos ao seu setor.')).toBeTruthy();
  });

  it('renders em dashes and empty states when metrics are null and totals are zero', async () => {
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'), () => json(emptyDashboard));

    const kpis = within(await screen.findByRole('region', { name: 'Indicadores principais' }));
    expect(kpis.getByText('0')).toBeTruthy();
    expect(kpis.getAllByText('—')).toHaveLength(3);
    expect(kpis.getByText('Sem avaliações')).toBeTruthy();
    expect(
      kpis.getByText('Sem avaliações').parentElement?.querySelector('svg.fill-current'),
    ).toBeNull();

    const details = within(screen.getByRole('region', { name: 'Detalhamento dos indicadores' }));
    expect(details.getAllByText('Sem dados no período.')).toHaveLength(6);
    expect(document.querySelectorAll('[data-slot=chart]')).toHaveLength(0);
  });

  it('keeps the ticket charts and empties only satisfaction when there are no survey answers', async () => {
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'), () =>
      json({
        ...sampleDashboard,
        satisfaction: { average: null, responses: 0, distribution: [] },
      }),
    );

    const details = within(
      await screen.findByRole('region', { name: 'Detalhamento dos indicadores' }),
    );
    const empty = details.getAllByText('Sem dados no período.');
    expect(empty).toHaveLength(1);
    expect(empty[0]?.closest('[data-slot=card]')?.querySelector('h2')?.textContent).toBe(
      'Distribuição da satisfação',
    );
    expect(details.getAllByRole('list')).toHaveLength(5);
    expect(document.querySelectorAll('[data-slot=chart]')).toHaveLength(5);
  });

  it('identifies a long sector in the chart without abbreviating the legend', async () => {
    const sector = sampleDashboard.bySector[0]!;
    const sectorName = 'Atendimento especializado e acompanhamento de serviços';
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'), () =>
      json({ ...sampleDashboard, bySector: [{ ...sector, sectorName }] }),
    );

    const legend = await screen.findByText(sectorName, { selector: 'li span' });
    const card = legend.closest('[data-slot=card]')!;
    expect(legend.classList.contains('wrap-anywhere')).toBe(true);
    expect(within(card as HTMLElement).getByTitle(sectorName)).toBeTruthy();
  });

  it('converts date inputs to ISO datetimes, rejects inverted ranges, and clears filters', async () => {
    const { reportCalls } = renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'));

    await screen.findByRole('region', { name: 'Indicadores principais' });
    expect(reportCalls).toHaveLength(1);
    expect(reportCalls[0]?.search).toBe('');

    const fromInput = screen.getByLabelText('Data inicial') as HTMLInputElement;
    const toInput = screen.getByLabelText('Data final') as HTMLInputElement;

    fireEvent.change(fromInput, { target: { value: '2026-10-01' } });
    fireEvent.change(toInput, { target: { value: '2026-10-31' } });

    await waitFor(() =>
      expect(
        reportCalls.some(
          (url) =>
            url.searchParams.get('from') === new Date(2026, 9, 1).toISOString() &&
            url.searchParams.get('to') === new Date(2026, 9, 31, 23, 59, 59, 999).toISOString(),
        ),
      ).toBe(true),
    );

    const callsBeforeInvalid = reportCalls.length;
    fireEvent.change(fromInput, { target: { value: '2026-11-10' } });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('A data inicial não pode ser posterior à data final.');
    expect(reportCalls).toHaveLength(callsBeforeInvalid);

    await userEvent.click(screen.getByRole('button', { name: 'Limpar' }));
    expect(fromInput.value).toBe('');
    expect(toInput.value).toBe('');
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Indicadores principais' })).toBeTruthy(),
    );
  });

  it('applies quick period presets and sends ISO datetime bounds', async () => {
    const { reportCalls } = renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'));

    await screen.findByRole('region', { name: 'Indicadores principais' });

    await userEvent.click(screen.getByRole('button', { name: 'Últimos 7 dias' }));

    const from = (screen.getByLabelText('Data inicial') as HTMLInputElement).value;
    const to = (screen.getByLabelText('Data final') as HTMLInputElement).value;
    await waitFor(() => {
      expect(reportCalls.at(-1)?.searchParams.get('from')).toBe(
        new Date(`${from}T00:00:00.000`).toISOString(),
      );
      expect(reportCalls.at(-1)?.searchParams.get('to')).toBe(
        new Date(`${to}T23:59:59.999`).toISOString(),
      );
    });
    expect(
      screen.getByRole('button', { name: 'Últimos 7 dias' }).getAttribute('aria-pressed'),
    ).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'Todo o período' }));
    expect(screen.getByLabelText('Data inicial')).toHaveProperty('value', '');
    expect(screen.getByLabelText('Data final')).toHaveProperty('value', '');
    expect(
      screen.getByRole('button', { name: 'Todo o período' }).getAttribute('aria-pressed'),
    ).toBe('true');
  });

  it('shows QueryError on 503 and retries when Tentar de novo is clicked', async () => {
    let attempts = 0;
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'), () => {
      attempts += 1;
      if (attempts === 1) {
        return json({ message: 'indisponivel', fieldErrors: {} }, 503);
      }
      return json(sampleDashboard);
    });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );

    await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByRole('region', { name: 'Indicadores principais' })).toBeTruthy();
    expect(attempts).toBe(2);
  });

  it('hides Exportar CSV without REPORT_EXPORT and triggers scoped CSV download with it', async () => {
    renderReports(makeSession(['REPORT_VIEW'], 'INSTALLATION'));
    await screen.findByRole('region', { name: 'Indicadores principais' });
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();

    cleanup();

    const createObjectURL = vi.fn(() => 'blob:http://localhost/test-csv');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));

    const { exportCalls, reportCalls } = renderReports(
      makeSession(['REPORT_VIEW', 'REPORT_EXPORT'], 'INSTALLATION'),
    );
    await screen.findByRole('region', { name: 'Indicadores principais' });

    fireEvent.change(screen.getByLabelText('Data inicial'), { target: { value: '2026-10-01' } });
    fireEvent.change(screen.getByLabelText('Data final'), { target: { value: '2026-10-31' } });

    await userEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    await waitFor(() => expect(exportCalls).toHaveLength(1));
    expect(exportCalls[0]?.searchParams.get('from')).toBe(new Date(2026, 9, 1).toISOString());
    expect(exportCalls[0]?.searchParams.get('to')).toBe(
      new Date(2026, 9, 31, 23, 59, 59, 999).toISOString(),
    );
    expect(exportCalls[0]?.search).toBe(reportCalls.at(-1)?.search);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/test-csv');
  });
});
