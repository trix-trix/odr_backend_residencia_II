import type { QueryClient } from '@tanstack/react-query';
import { createRouter, type RouterHistory } from '@tanstack/react-router';

import { routeTree } from './routes';

/**
 * `basepath` is `/e/<slug>` in the browser, where the address bar carries the company.
 * `history` is for tests, which render the app on an in-memory history without one.
 */
export function createAppRouter(
  queryClient: QueryClient,
  history?: RouterHistory,
  basepath?: string,
) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    ...(history ? { history } : {}),
    ...(basepath ? { basepath } : {}),
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
