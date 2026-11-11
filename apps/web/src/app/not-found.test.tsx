// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { NotFound } from './not-found';

afterEach(cleanup);

function renderInRouter() {
  const root = createRootRoute();
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: NotFound,
  });
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
}

describe('NotFound', () => {
  it('shows the title', async () => {
    renderInRouter();

    expect(await screen.findByRole('heading', { name: 'Página não encontrada' })).toBeTruthy();
  });

  it('links back to the home page', async () => {
    renderInRouter();

    const link = await screen.findByRole('link', { name: 'Voltar ao início' });
    expect(link.getAttribute('href')).toBe('/');
  });
});
