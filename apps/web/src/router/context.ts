import type { QueryClient } from '@tanstack/react-query';

/** What every route's `beforeLoad` and loaders can reach. */
export interface RouterContext {
  queryClient: QueryClient;
}
