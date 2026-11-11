// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationsLink } from './notifications-link';

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Answers the unread count with `count`, or fails when `count` is `'error'`. */
function stubUnreadCount(count: number | 'error') {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    if (input.toString() !== '/api/notifications/unread-count') {
      return new Response(null, { status: 404 });
    }
    if (count === 'error') return new Response(null, { status: 500 });
    return json({ count });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** A minimal router, so the link resolves `/notificacoes` without the app's route tree. */
function renderLink() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute({ component: () => <NotificationsLink /> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('NotificationsLink', () => {
  it('names the count in plural and shows it as a badge', async () => {
    stubUnreadCount(3);
    renderLink();

    const link = await screen.findByRole('link', { name: 'Notificações, 3 não lidas' });
    expect(link.getAttribute('href')).toBe('/notificacoes');
    expect(link.textContent).toContain('3');
  });

  it('uses the singular for one unread notification', async () => {
    stubUnreadCount(1);
    renderLink();

    const link = await screen.findByRole('link', { name: 'Notificações, 1 não lida' });
    expect(link.textContent).toContain('1');
  });

  it('caps the badge at 99+ but keeps the exact count in the label', async () => {
    stubUnreadCount(120);
    renderLink();

    const link = await screen.findByRole('link', { name: 'Notificações, 120 não lidas' });
    expect(link.textContent).toContain('99+');
    expect(link.textContent).not.toContain('120');
  });

  it('shows only the plain label when there are no unread notifications', async () => {
    stubUnreadCount(0);
    renderLink();

    const link = await screen.findByRole('link', { name: 'Notificações' });
    expect(link.hasAttribute('aria-label')).toBe(false);
    expect(link.querySelector('span')).toBeNull();
  });

  it('shows only the plain label, with no message, when the count fails', async () => {
    const fetchMock = stubUnreadCount('error');
    renderLink();

    const link = await screen.findByRole('link', { name: 'Notificações' });
    await act(async () => {
      await fetchMock.mock.results[0]?.value;
    });
    expect(link.hasAttribute('aria-label')).toBe(false);
    expect(link.querySelector('span')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
