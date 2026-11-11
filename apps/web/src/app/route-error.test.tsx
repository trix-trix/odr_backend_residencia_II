// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '@/lib/api/client';

import { RouteError } from './route-error';

afterEach(cleanup);

function renderInRouter(error: Error, reset = vi.fn()) {
  const root = createRootRoute();
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <RouteError error={error} reset={reset} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
  return { reset };
}

describe('RouteError', () => {
  it('shows the message for a known API error', async () => {
    renderInRouter(new ApiRequestError(503, null, 'x'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
    );
  });

  it('shows the generic message and never the raw error text', async () => {
    renderInRouter(new Error('segredo interno'));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(
      'Algo deu errado ao abrir esta página. Tente de novo ou volte ao início.',
    );
    expect(document.body.textContent).not.toContain('segredo interno');
  });

  it('calls reset once when "Tentar de novo" is clicked', async () => {
    const { reset } = renderInRouter(new Error('falha'));

    await userEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('links back to the home page', async () => {
    renderInRouter(new Error('falha'));

    const link = await screen.findByRole('link', { name: 'Voltar ao início' });
    expect(link.getAttribute('href')).toBe('/');
  });
});
