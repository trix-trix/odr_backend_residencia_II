// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
import { createAppRouter } from '@/router';

const categoryId = '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10';
const ticketId = '7c4e9d20-1a2b-4c3d-9e8f-0a1b2c3d4e5f';

const consumer: AccountResponse = {
  id: '11111111-1111-4111-8111-111111111111',
  name: null,
  email: null,
  kind: 'CONSUMER',
  anonymous: true,
  scope: 'SELF',
  role: null,
  permissions: ['TICKET_SUBMIT', 'TICKET_VIEW_OWN', 'TICKET_REPLY', 'SURVEY_RESPOND'],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderDenunciar(session: AuthSessionResponse) {
  const submittedPayloads: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const { pathname } = new URL(String(input), 'http://localhost');
      if (pathname === '/api/auth/session') return json(session);
      if (pathname === '/api/auth/csrf')
        return json({ headerName: 'X-CSRF-TOKEN', token: 'csrf-token' });
      if (pathname === '/api/categories') {
        return json([
          {
            id: categoryId,
            name: 'Conduta e Compliance',
            description: null,
            defaultSectorId: null,
            defaultPriority: 'HIGH',
            enabled: true,
            version: 0,
          },
        ]);
      }
      if (pathname === '/api/tickets' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        submittedPayloads.push(body);
        return json(
          {
            ticket: {
              id: ticketId,
              type: 'DENUNCIA',
              categoryId,
              categoryName: 'Conduta e Compliance',
              problem: String(body.problem),
              details: (body.details as string | null) ?? null,
              incidentDate: (body.incidentDate as string | null) ?? null,
              involved: (body.involved as string | null) ?? null,
              proposedSolution: null,
              status: 'ROUTED',
              priority: 'HIGH',
              trackingCode: 'DN9K-4TXP-92HD',
              sectorId: null,
              sectorName: null,
              assigneeId: null,
              assignee: null,
              resolutionPath: null,
              resolution: null,
              createdAt: '2026-11-28T16:00:00.000Z',
              updatedAt: '2026-11-28T16:00:00.000Z',
              firstResponseDueAt: '2026-12-08T16:00:00.000Z',
              firstRespondedAt: null,
              consumerReplyDueAt: null,
              slaStatus: 'ON_TRACK',
              resolvedAt: null,
              closedAt: null,
            },
            trackingCode: 'DN9K-4TXP-92HD',
            trackingCodeNotice: 'Guarde este código em local seguro.',
          },
          201,
        );
      }
      return json({ message: 'not found', fieldErrors: {} }, 404);
    }),
  );

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: ['/denunciar'] }),
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, submittedPayloads };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('DenunciationPage (/denunciar)', () => {
  it('offers anonymous entry and confidentiality notice to unauthenticated visitors', async () => {
    renderDenunciar({
      authenticated: false,
      account: null,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Canal de denúncias' }),
    ).toBeTruthy();
    expect(screen.getByText('Você pode denunciar sem se identificar')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Registrar denúncia anonimamente' }),
    ).toBeTruthy();
  });

  it('submits a DENUNCIA ticket and shows the tracking code confirmation', async () => {
    const { submittedPayloads } = renderDenunciar({
      authenticated: true,
      account: consumer,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    const user = userEvent.setup();
    expect(await screen.findByText('Sigilo e confidencialidade')).toBeTruthy();

    await user.selectOptions(screen.getByLabelText('Categoria da denúncia'), categoryId);
    await user.type(screen.getByLabelText('Resumo da denúncia'), 'Relato confidencial de fraude');
    await user.type(
      screen.getByLabelText('Relato detalhado (opcional)'),
      'Detalhes do ocorrido na filial.',
    );
    await user.click(screen.getByRole('button', { name: 'Registrar denúncia' }));

    expect(await screen.findByTestId('tracking-code')).toBeTruthy();
    expect(screen.getByTestId('tracking-code').textContent).toBe('DN9K-4TXP-92HD');

    await waitFor(() => expect(submittedPayloads).toHaveLength(1));
    expect(submittedPayloads[0]).toMatchObject({
      type: 'DENUNCIA',
      categoryId,
      problem: 'Relato confidencial de fraude',
      details: 'Detalhes do ocorrido na filial.',
    });
  });
});
