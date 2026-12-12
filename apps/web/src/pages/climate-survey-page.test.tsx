// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  AccountResponse,
  AuthSessionResponse,
  CurrentClimateSurvey,
} from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const employee: AccountResponse = {
  id: '5b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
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
    permissions: [],
  },
  permissions: [],
};

const session: AuthSessionResponse = {
  authenticated: true,
  account: employee,
  company: { slug: 'acme', name: 'Acme Comércio' },
  staffSignIn: 'NONE',
};

const PROMPTS = [
  'Minha liderança me apoia e me dá retorno claro sobre o meu trabalho.',
  'Minha carga de trabalho é adequada ao tempo que tenho para realizá-la.',
  'A comunicação entre as equipes e com a gestão é clara.',
  'Sinto que pertenço à equipe e que meu trabalho é valorizado.',
  'Eu recomendaria esta empresa como um bom lugar para trabalhar.',
];
const SURVEY_ID = '7e6d2a55-0f4b-4c3d-9eb5-6b9d4c2f1a54';
const questionId = (position: number) => `8f7e3b66-1a5c-4d4e-8fc6-7c0e5d3a2b6${position}`;

const open: CurrentClimateSurvey = {
  answered: false,
  survey: {
    id: SURVEY_ID,
    title: 'Clima 2026',
    questions: [
      ...PROMPTS.map((prompt, index) => ({
        id: questionId(index + 1),
        position: index + 1,
        prompt,
        answerType: 'SCORE' as const,
        required: true,
      })),
      {
        id: questionId(6),
        position: 6,
        prompt: 'Quer deixar um comentário ou uma sugestão?',
        answerType: 'TEXT' as const,
        required: false,
      },
    ],
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage(current: CurrentClimateSurvey, submitStatus = 201) {
  const posts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/auth/session')) return json(session);
      if (url.includes('/api/auth/csrf')) return json({ headerName: 'X-CSRF-TOKEN', token: 't' });
      if (url === '/api/climate-surveys/current' && method === 'GET') return json(current);
      if (url === `/api/climate-surveys/${SURVEY_ID}/responses` && method === 'POST') {
        posts.push(JSON.parse(String(init?.body)));
        return submitStatus === 201
          ? json({ surveyId: SURVEY_ID, status: 'RECORDED' }, 201)
          : json({ message: 'You already answered this climate survey', fieldErrors: {} }, 409);
      }
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/pesquisa-de-clima'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return posts;
}

/** Picks a score in the radio group labelled by the question's prompt. */
async function choose(prompt: string, name: string) {
  const group = await screen.findByRole('radiogroup', { name: new RegExp(prompt.slice(0, 20)) });
  await userEvent.click(within(group).getByRole('radio', { name }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('ClimateSurveyPage', () => {
  it('shows a labelled 1 to 5 scale per question and posts the answers once sent', async () => {
    const posts = renderPage(open);

    const first = await screen.findByRole('radiogroup', { name: `1. ${PROMPTS[0]}` });
    expect(
      within(first)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('aria-labelledby'))
        .map((labelId) => document.getElementById(labelId ?? '')?.textContent),
    ).toEqual([
      '1 Discordo totalmente',
      '2 Discordo',
      '3 Nem concordo nem discordo',
      '4 Concordo',
      '5 Concordo totalmente',
    ]);
    const names = [
      '5 Concordo totalmente',
      '4 Concordo',
      '3 Nem concordo nem discordo',
      '2 Discordo',
      '1 Discordo totalmente',
    ];
    for (const [index, prompt] of PROMPTS.entries()) await choose(prompt, names[index]!);
    await userEvent.type(
      screen.getByLabelText('6. Quer deixar um comentário ou uma sugestão? (opcional)'),
      '  Mais café  ',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }));

    expect(await screen.findByText('Obrigado por responder.')).toBeTruthy();
    expect(posts).toEqual([
      {
        items: [
          { questionId: questionId(1), score: 5 },
          { questionId: questionId(2), score: 4 },
          { questionId: questionId(3), score: 3 },
          { questionId: questionId(4), score: 2 },
          { questionId: questionId(5), score: 1 },
          { questionId: questionId(6), text: 'Mais café' },
        ],
      },
    ]);
  });

  it('warns, next to the text field, that what is written may identify the author', async () => {
    renderPage(open);

    const field = await screen.findByLabelText(/Quer deixar um comentário/);
    const described = (field.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((describedId) => document.getElementById(describedId)?.textContent)
      .join(' ');
    expect(described).toMatch(/O que você escrever pode identificar você/);
  });

  it('leaves out an empty comment', async () => {
    const posts = renderPage(open);

    for (const prompt of PROMPTS) await choose(prompt, '3 Nem concordo nem discordo');
    await userEvent.type(screen.getByLabelText(/Quer deixar um comentário/), '   ');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }));

    await screen.findByText('Obrigado por responder.');
    expect((posts[0] as { items: unknown[] }).items).toHaveLength(5);
  });

  it('points at the unanswered required question and does not call the API', async () => {
    const posts = renderPage(open);

    for (const prompt of PROMPTS.filter((_, index) => index !== 1)) {
      await choose(prompt, '4 Concordo');
    }
    await userEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Responda esta pergunta.');
    const group = screen.getByRole('radiogroup', { name: `2. ${PROMPTS[1]}` });
    expect(group.getAttribute('aria-describedby')).toBe(alert.id);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(posts).toEqual([]);

    await choose(PROMPTS[1]!, '2 Discordo');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explains a refused submission and offers to reload', async () => {
    renderPage(open, 409);

    for (const prompt of PROMPTS) await choose(prompt, '4 Concordo');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar respostas' }));

    expect(await screen.findByText(/não aceita mais a sua resposta/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Atualizar a página' })).toBeTruthy();
  });

  it('shows a confirmation instead of the form once answered', async () => {
    renderPage({ ...open, answered: true });

    expect(await screen.findByText('Obrigado por responder.')).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Enviar respostas' })).toBeNull();
  });

  it('says when no survey is open', async () => {
    renderPage({ survey: null, answered: false });

    expect(await screen.findByText('Nenhuma pesquisa de clima aberta agora.')).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });
});
