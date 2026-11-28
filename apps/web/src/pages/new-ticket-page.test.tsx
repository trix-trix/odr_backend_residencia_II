// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AccountResponse, AuthSessionResponse } from '@residencia/contracts';

import { resetCsrfToken } from '@/lib/api/client';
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

const visitante: AuthSessionResponse = {
  authenticated: false,
  account: null,
  company: { slug: 'acme', name: 'Acme' },
  staffSignIn: 'NONE',
};

const categoria = {
  id: '3f2a8c11-6b0d-4c9e-9a71-2d5f0e8b7c10',
  name: 'Cobrança indevida',
  description: null,
  defaultSectorId: null,
  defaultPriority: null,
  enabled: true,
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Simulates the server: the session decides the visitor state, the rest answers by path. */
function stubServer(sessao: AuthSessionResponse, ticketsData: unknown[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const { pathname } = new URL(String(input), 'http://localhost');
      if (pathname === '/api/auth/session') return json(sessao);
      if (pathname === '/api/categories') return json([categoria]);
      if (pathname === '/api/tickets')
        return json({
          data: ticketsData,
          pagination: {
            page: 1,
            pageSize: 20,
            total: ticketsData.length,
            totalPages: ticketsData.length > 0 ? 1 : 0,
          },
        });
      return json({ message: 'nao encontrado', fieldErrors: {} }, 404);
    }),
  );
}

function renderAt(path: string, sessao: AuthSessionResponse, ticketsData: unknown[] = []) {
  stubServer(sessao, ticketsData);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetCsrfToken();
});

describe('NewTicketPage', () => {
  it('opens the registration wizard at its first step', async () => {
    renderAt('/reclamacoes/nova', {
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Nova reclamação' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Informar problema' })).toBeTruthy();
  });

  it('sends a visitor without a session to sign in', async () => {
    const router = renderAt('/reclamacoes/nova', visitante);

    await waitFor(() => expect(router.state.location.pathname).toBe('/entrar'));
  });

  it('explains that cancelling keeps the draft for an identified consumer', async () => {
    renderAt('/reclamacoes/nova', {
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Cancelar o registro?' });
    expect(
      within(dialog).getByText('Seu rascunho será salvo e você poderá retomá-lo depois.'),
    ).toBeTruthy();
  });

  it('warns an anonymous consumer that cancelling discards the text', async () => {
    renderAt('/reclamacoes/nova', {
      authenticated: true,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
      account: { ...conta, name: null, email: null, anonymous: true },
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));

    const dialog = await screen.findByRole('dialog', { name: 'Cancelar o registro?' });
    expect(
      within(dialog).getByText(
        'Como você está sem login, o que você escreveu será descartado e não poderá ser recuperado.',
      ),
    ).toBeTruthy();
  });

  it('blocks a second ticket when an anonymous consumer already has one and links to it', async () => {
    const existingId = '7c4e9d20-1a2b-4c3d-9e8f-0a1b2c3d4e5f';
    const router = renderAt(
      '/reclamacoes/nova',
      {
        authenticated: true,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
        account: { ...conta, name: null, email: null, anonymous: true },
      },
      [
        {
          id: existingId,
          trackingCode: 'K7QM-4TXP-92HD',
          type: 'RECLAMACAO',
          status: 'SUBMITTED',
          priority: null,
          problem: 'Cobrança duplicada',
          categoryId: categoria.id,
          categoryName: categoria.name,
          sectorId: null,
          assigneeId: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          firstResponseDueAt: '2026-01-11T00:00:00.000Z',
          firstRespondedAt: null,
          consumerReplyDueAt: null,
          slaStatus: 'ON_TRACK',
        },
      ],
    );

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reclamação já registrada' }),
    ).toBeTruthy();
    expect(screen.getByText('K7QM-4TXP-92HD')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2, name: 'Informar problema' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Ver minha reclamação' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/reclamacoes/${existingId}`));
  });

  it('returns to the complaint list when the cancellation is confirmed', async () => {
    const router = renderAt('/reclamacoes/nova', {
      authenticated: true,
      account: conta,
      company: { slug: 'acme', name: 'Acme' },
      staffSignIn: 'NONE',
    });
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await user.click(await screen.findByRole('button', { name: 'Cancelar registro' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/reclamacoes'));
  });
});
