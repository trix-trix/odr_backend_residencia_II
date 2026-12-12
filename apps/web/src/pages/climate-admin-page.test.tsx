// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  ClimateSurveyResults,
  ClimateSurveySummary,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const manager = (permissions: AccountResponse['permissions']): AuthSessionResponse => ({
  authenticated: true,
  company: { slug: 'acme', name: 'Acme Comércio' },
  staffSignIn: 'NONE',
  account: {
    id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    name: 'Marina Lopes',
    email: null,
    kind: 'EMPLOYEE',
    anonymous: false,
    scope: 'INSTALLATION',
    role: {
      id: '6c5d1f44-9e3a-4f2b-8da4-5a8c3b1e0f43',
      code: 'ADMIN',
      name: 'Administradora',
      scope: 'INSTALLATION',
      permissions,
    },
    permissions,
  },
});

const cycle = (
  index: number,
  status: ClimateSurveySummary['status'],
  respondents = 0,
): ClimateSurveySummary => ({
  id: `9a8f4c77-2b6d-4e5f-9ad7-8d1f6e4b3c7${index}`,
  title: `Clima ${2020 + index}`,
  status,
  createdAt: '2026-11-02T12:00:00.000Z',
  openedAt: status === 'DRAFT' ? null : '2026-11-03T12:00:00.000Z',
  closedAt: status === 'CLOSED' ? '2026-11-30T12:00:00.000Z' : null,
  respondents,
});

const question = (position: number, answerType: 'SCORE' | 'TEXT' = 'SCORE') => ({
  id: `0b9a5d88-3c7e-4f6a-8be8-9e2a7f5c4d8${position}`,
  position,
  prompt:
    answerType === 'TEXT' ? 'Quer deixar um comentário ou uma sugestão?' : `Frase ${position}`,
  answerType,
});

const hidden = { sufficient: false, average: null, distribution: null, comments: null };

function resultsFor(survey: ClimateSurveySummary): ClimateSurveyResults {
  const base = { survey, minimumRespondents: 5 };
  if (survey.status !== 'CLOSED') {
    return { ...base, outcome: 'NOT_CLOSED', questions: [{ ...question(1), ...hidden }] };
  }
  if (survey.respondents < 5) {
    return { ...base, outcome: 'INSUFFICIENT_DATA', questions: [{ ...question(1), ...hidden }] };
  }
  return {
    ...base,
    outcome: 'AVAILABLE',
    questions: [
      {
        ...question(1),
        sufficient: true,
        average: 3.2,
        distribution: [1, 1, 0, 2, 1],
        comments: null,
      },
      { ...question(2), ...hidden },
      {
        ...question(6, 'TEXT'),
        sufficient: true,
        average: null,
        distribution: null,
        comments: [
          'Abrir vagas',
          'Bom ambiente',
          'Comunicação melhor',
          'Mais café',
          'Ótima equipe',
        ],
      },
    ],
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(
  initial: ClimateSurveySummary[],
  permissions: AccountResponse['permissions'] = ['CLIMATE_SURVEY_MANAGE'],
) {
  const surveys = [...initial];
  const calls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/auth/session')) return json(manager(permissions));
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url === '/api/climate-surveys' && method === 'GET') return json(surveys);
      if (url === '/api/climate-surveys' && method === 'POST') {
        const { title } = JSON.parse(String(init?.body)) as { title: string };
        calls.push(`create ${title}`);
        const created = { ...cycle(9, 'DRAFT'), title };
        surveys.unshift(created);
        return json(created, 201);
      }
      const change = /^\/api\/climate-surveys\/([^/]+)\/(open|close)$/.exec(url);
      if (change && method === 'POST') {
        const index = surveys.findIndex((survey) => survey.id === change[1]);
        const old = surveys[index]!;
        calls.push(`${change[2]} ${old.title}`);
        surveys[index] =
          change[2] === 'open'
            ? { ...old, status: 'OPEN', openedAt: '2026-12-01T12:00:00.000Z' }
            : { ...old, status: 'CLOSED', closedAt: '2026-12-10T12:00:00.000Z' };
        return json(surveys[index]);
      }
      const results = /^\/api\/climate-surveys\/([^/]+)\/results$/.exec(url);
      if (results && method === 'GET') {
        return json(resultsFor(surveys.find((survey) => survey.id === results[1])!));
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/pesquisa-de-clima/gestao'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { calls, router };
}

/** The list item of the cycle with this title. */
async function row(title: string) {
  const heading = await screen.findByRole('heading', { name: title, level: 3 });
  return within(heading.closest('li')!);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('ClimateAdminPage', () => {
  it('creates a cycle, which appears as a draft', async () => {
    const { calls } = renderPage([]);

    expect(await screen.findByText('Nenhum ciclo criado ainda.')).toBeTruthy();
    await userEvent.type(screen.getByLabelText('Título do ciclo'), 'Clima 2027');
    await userEvent.click(screen.getByRole('button', { name: 'Criar ciclo' }));

    expect(await screen.findByText('Ciclo “Clima 2027” criado como rascunho.')).toBeTruthy();
    expect((await row('Clima 2027')).getByText('Rascunho')).toBeTruthy();
    expect(calls).toEqual(['create Clima 2027']);
  });

  it('refuses a blank title without calling the API', async () => {
    const { calls } = renderPage([]);

    await userEvent.type(await screen.findByLabelText('Título do ciclo'), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Criar ciclo' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/Informe um título/);
    expect(calls).toEqual([]);
  });

  it('opens a draft only after confirmation', async () => {
    const { calls } = renderPage([cycle(1, 'DRAFT')]);

    await userEvent.click((await row('Clima 2021')).getByRole('button', { name: 'Abrir' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Abrir o ciclo “Clima 2021”?')).toBeTruthy();
    expect(calls).toEqual([]);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abrir ciclo' }));

    await waitFor(async () => expect((await row('Clima 2021')).getByText('Aberto')).toBeTruthy());
    expect(calls).toEqual(['open Clima 2021']);
  });

  it('does nothing when the confirmation is cancelled', async () => {
    const { calls } = renderPage([cycle(1, 'OPEN', 3)]);

    await userEvent.click((await row('Clima 2021')).getByRole('button', { name: 'Encerrar' }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls).toEqual([]);
  });

  it('closes an open cycle after confirmation', async () => {
    const { calls } = renderPage([cycle(1, 'OPEN', 3)]);

    await userEvent.click((await row('Clima 2021')).getByRole('button', { name: 'Encerrar' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Encerrar ciclo',
      }),
    );

    await waitFor(async () =>
      expect((await row('Clima 2021')).getByText('Encerrado')).toBeTruthy(),
    );
    expect(calls).toEqual(['close Clima 2021']);
    expect((await row('Clima 2021')).queryByRole('button', { name: 'Encerrar' })).toBeNull();
  });

  it('shows the aggregated results of a closed cycle', async () => {
    renderPage([cycle(1, 'CLOSED', 5)]);

    await userEvent.click(
      (await row('Clima 2021')).getByRole('button', { name: 'Ver resultados' }),
    );

    const panel = within(await screen.findByRole('region', { name: 'Resultados: Clima 2021' }));
    expect(await panel.findByText('3,20')).toBeTruthy();
    const table = panel.getByRole('table', { name: 'Respostas por nota' });
    expect(
      within(table)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['1', '1', '0', '2', '1']);
    const second = panel.getByRole('heading', { name: '2. Frase 2' }).closest('li')!;
    expect(within(second).getByText('Dados insuficientes')).toBeTruthy();
    expect(
      panel
        .getAllByRole('listitem')
        .filter((item) => item.closest('ul'))
        .map((item) => item.textContent),
    ).toEqual(['Abrir vagas', 'Bom ambiente', 'Comunicação melhor', 'Mais café', 'Ótima equipe']);
  });

  it('says the data is insufficient below the minimum of respondents', async () => {
    renderPage([cycle(1, 'CLOSED', 4)]);

    await userEvent.click(
      (await row('Clima 2021')).getByRole('button', { name: 'Ver resultados' }),
    );

    const panel = within(await screen.findByRole('region', { name: 'Resultados: Clima 2021' }));
    expect(await panel.findByText('Dados insuficientes.')).toBeTruthy();
    expect(panel.queryByRole('table')).toBeNull();
  });

  it('says results appear after closing while the cycle is open', async () => {
    renderPage([cycle(1, 'OPEN', 7)]);

    await userEvent.click(
      (await row('Clima 2021')).getByRole('button', { name: 'Ver resultados' }),
    );

    const panel = within(await screen.findByRole('region', { name: 'Resultados: Clima 2021' }));
    expect(
      await panel.findByText('Os resultados aparecem depois do encerramento do ciclo.'),
    ).toBeTruthy();
    expect(panel.queryByRole('table')).toBeNull();
  });

  it('sends an employee without CLIMATE_SURVEY_MANAGE away', async () => {
    const { router } = renderPage([cycle(1, 'CLOSED', 5)], ['TICKET_VIEW_ASSIGNED']);

    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(screen.queryByRole('heading', { name: 'Gestão do clima' })).toBeNull();
  });
});
