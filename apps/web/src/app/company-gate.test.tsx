// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryHistory } from '@tanstack/react-router';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/lib/query-client';
import { createAppRouter } from '@/router';

import { CompanyGate } from './company-gate';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderGate(response: Response, path = '/') {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  const queryClient: QueryClient = createQueryClient();
  const router = createAppRouter(
    queryClient,
    createMemoryHistory({ initialEntries: [`/e/ghost${path}`] }),
    '/e/ghost',
  );
  render(
    <QueryClientProvider client={queryClient}>
      <CompanyGate router={router} slug="ghost" />
    </QueryClientProvider>,
  );
  return { fetchMock, router };
}

it('shows the unknown company screen when the session call answers 404', async () => {
  renderGate(new Response(JSON.stringify({ message: 'Company not found' }), { status: 404 }));
  expect(await screen.findByRole('heading', { name: 'Empresa não encontrada' })).toBeTruthy();
  expect(screen.getByLabelText('Endereço da empresa')).toBeTruthy();
});

it('renders the app, under the base path, for a known company', async () => {
  const { router } = renderGate(
    new Response(
      JSON.stringify({
        authenticated: false,
        account: null,
        company: { slug: 'acme', name: 'Acme' },
        staffSignIn: 'NONE',
      }),
      { status: 200 },
    ),
  );
  expect(await screen.findByRole('link', { name: 'Acme' })).toBeTruthy();
  expect(router.history.location.pathname).toBe('/e/ghost/');
  await userEvent.click(screen.getByRole('button', { name: 'Opções da empresa' }));
  expect(
    (await screen.findByRole('menuitem', { name: 'Trocar empresa' })).getAttribute('href'),
  ).toBe('/');
});
